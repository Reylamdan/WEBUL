const supabase = require("../config/supabase");
const env = require("../config/env");
const AppError = require("../utils/AppError");
const { describeProviderError } = require("../utils/coverStorage");
const { assertWithinDurationLimit } = require("../utils/videoValidator");
const { readVideoDuration } = require("../utils/videoDuration");
const { isDrivePath, fileIdOf, mediaUrl, uploadMedia, forgetMedia } = require("../utils/mediaStorage");
const { removeDriveFilesQuietly } = require("../utils/driveStorage");

const MEDIA_TABLE = "media_videos";

const safeModuleName = (moduleName) =>
  String(moduleName || "general").toLowerCase().replace(/[^a-z0-9_-]/g, "");

const storageError = (context, error) => {
  console.error(`[STORAGE] ${context}: ${describeProviderError(error)}`);
  return new AppError("Terjadi kesalahan pada penyimpanan video", 502, "STORAGE_ERROR");
};

// URL dibentuk saat dibaca (ikut BACKEND_PUBLIC_URL). Drive tidak menyediakan poster publik.
const videoUrlOf = (row) => (isDrivePath(row.public_id) ? mediaUrl(row.public_id) : row.secure_url);
const thumbnailUrlOf = (row) => row.thumbnail_url || null;

// Mengunggah buffer video (sudah divalidasi) ke Google Drive.
const uploadVideoObject = async (moduleName, recordId, video) => {
  const duration = readVideoDuration(video.buffer, video.mimeType);
  // Batas durasi diperiksa SEBELUM mengunggah.
  if (duration !== null) assertWithinDurationLimit(duration, env.video.maxDurationSeconds);

  let publicId;
  try {
    publicId = await uploadMedia({
      kind: "video",
      moduleName: safeModuleName(moduleName),
      ownerId: recordId,
      buffer: video.buffer,
      mimeType: video.mimeType,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw storageError("video: upload Google Drive", error);
  }

  return {
    publicId,
    url: mediaUrl(publicId),
    thumbnailUrl: "", // kolom NOT NULL; Drive tidak menyediakan poster publik
    width: null,
    height: null,
    format: video.extension,
    bytes: video.size,
    duration,
  };
};

// Menghapus video tanpa memutus respons ke klien. Kegagalan masuk antrean drive_cleanup_queue.
const removeVideoQuietly = async (publicId, context) => {
  if (!isDrivePath(publicId)) return;
  forgetMedia(publicId);
  await removeDriveFilesQuietly([fileIdOf(publicId)], context);
};

const removeNewVideoQuietly = (publicId, context) =>
  removeVideoQuietly(publicId, `kompensasi: ${context}`);

// Dipanggil SETELAH konten induk (berita/pengumuman) berhasil dihapus. record_id di media_videos bersifat
// polimorfik (tanpa foreign key), jadi baris video dan file-nya tidak ikut terhapus otomatis.
// Fungsi ini TIDAK PERNAH melempar error: respons hapus konten tidak boleh gagal karena video.
// Baris DB dihapus lebih dulu (per id + public_id), baru asetnya; kegagalan destroy -> [ORPHAN] + antrean.
const purgeVideosForRecord = async (moduleName, recordId, context) => {
  try {
    const { data, error } = await supabase
      .from(MEDIA_TABLE)
      .select("id, public_id")
      .eq("owner_module", moduleName)
      .eq("record_id", recordId);
    if (error) throw error;

    for (const row of data || []) {
      const { data: deleted, error: deleteError } = await supabase
        .from(MEDIA_TABLE)
        .delete()
        .eq("id", row.id)
        .eq("public_id", row.public_id)
        .select("id")
        .maybeSingle();
      if (deleteError || !deleted) {
        console.error(`[ORPHAN] video:${row.public_id} (${context}): baris media_videos tidak terhapus`);
        continue;
      }
      await removeVideoQuietly(row.public_id, context);
    }
  } catch (error) {
    console.error(
      `[ORPHAN] media_videos ${moduleName}/${recordId} (${context}): gagal memproses video konten (kode: ${
        (error && error.code) || "-"
      })`
    );
  }
};

module.exports = {
  purgeVideosForRecord,
  MEDIA_TABLE,
  videoUrlOf,
  thumbnailUrlOf,
  uploadVideoObject,
  removeVideoQuietly,
  removeNewVideoQuietly,
};