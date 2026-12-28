const supabase = require("../config/supabase");
const AppError = require("./AppError");
const { isDrivePath, fileIdOf, mediaUrl, uploadMedia, removeMedia, forgetMedia } = require("./mediaStorage");
const { removeDriveFilesQuietly } = require("./driveStorage");

// ---------------------------------------------------------------------------------------------
// Penyimpanan GAMBAR (cover berita, agenda, struktur organisasi, profil, fasilitas, beranda, CMS).
//
// Semua unggahan BARU disimpan di Google Drive (lihat utils/mediaStorage.js).
// Gambar LAMA di Supabase Storage (mis. "covers/<id>/<uuid>.jpg") tetap bisa ditampilkan & dihapus.
// ---------------------------------------------------------------------------------------------
const BUCKET = "news-images"; // hanya untuk gambar lama di Supabase
const CACHE_CONTROL = "31536000"; // satu tahun (gambar lama Supabase)
// Builder menentukan modul & pemilik; path final (berisi file ID Drive) dikembalikan uploadCoverObject.
const buildImageTarget = (moduleName, ownerId) => ({ moduleName, ownerId: String(ownerId) });

const buildCoverPath = (newsId) => buildImageTarget("news", newsId);
const buildAgendaImagePath = (eventId) => buildImageTarget("agenda", eventId);
const buildOrganizationImagePath = (unitId) => buildImageTarget("organization", unitId);
const buildProfileImagePath = (section) => buildImageTarget("profile", section);
const buildFacilityImagePath = (facilityId) => buildImageTarget("facilities", facilityId);
const buildHomepageImagePath = (photoId) => buildImageTarget("homepage", photoId);
const buildPartnerLogoPath = (partnerId) => buildImageTarget("partners", partnerId);
const buildRectorReportCoverPath = (reportId) => buildImageTarget("rector-reports", reportId);
const buildLpmCoverPath = (moduleName, recordId) => buildImageTarget(moduleName, recordId);
// Gambar halaman CMS buatan admin utama. pageId dipakai agar objek mudah dilacak per halaman.
const buildCmsImagePath = (pageId) => buildImageTarget("cms", pageId);

const getCoverPublicUrl = (coverPath) => {
  if (!coverPath) return null;
  if (isDrivePath(coverPath)) return mediaUrl(coverPath);
  return supabase.storage.from(BUCKET).getPublicUrl(coverPath).data.publicUrl;
};

// Ringkasan error provider yang AMAN dicatat: hanya kategori, status HTTP, dan kode pendek.
// Pesan error tidak pernah dipakai karena bisa memuat kredensial.
const SAFE_CODE = /^[A-Z][A-Z0-9_]{1,40}$/;

const describeProviderError = (error) => {
  const isObj = error && typeof error === "object";
  const rawStatus = isObj ? Number(error.http_code ?? error.statusCode ?? error.status) : NaN;
  const status = Number.isInteger(rawStatus) && rawStatus >= 100 && rawStatus <= 599 ? rawStatus : null;
  const rawCode = isObj && typeof error.code === "string" ? error.code : "";
  const code = SAFE_CODE.test(rawCode) ? rawCode : null;

  let category = "unknown";
  if (status === 401 || status === 403) category = "auth";
  else if (status === 404) category = "not_found";
  else if (status === 429) category = "rate_limit";
  else if (status >= 500) category = "provider";
  else if (status >= 400) category = "request";

  return `kategori=${category} http=${status ?? "-"} kode=${code ?? "-"}`;
};

const storageError = (context, error) => {
  console.error(`[STORAGE] ${context}: ${describeProviderError(error)}`);
  return new AppError("Terjadi kesalahan pada penyimpanan gambar", 502, "STORAGE_ERROR");
};

// Mengunggah buffer gambar (sudah divalidasi & di-encode ulang) ke Google Drive.
// `target` berasal dari salah satu builder di atas. Mengembalikan path untuk disimpan di database.
const uploadCoverObject = async (target, buffer, mimeType) => {
  try {
    return await uploadMedia({ kind: "image", ...target, buffer, mimeType });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw storageError("gambar: upload Google Drive", error);
  }
};

// Gambar Drive dipindah ke sampah/dihapus; gambar lama dihapus dari Supabase.
const removeCoverObject = async (coverPath) => {
  if (!coverPath) return;
  if (isDrivePath(coverPath)) return removeMedia(coverPath);

  const { error } = await supabase.storage.from(BUCKET).remove([coverPath]);
  if (error) throw error;
};

const logOrphan = (coverPath, context, error) => {
  console.error(
    `[ORPHAN] ${coverPath} (${context}): ${(error && error.message) || error}`
  );
};

// Penghapusan file bersifat best-effort. Kegagalan tidak boleh mengubah respons
// sukses menjadi error; file yang tertinggal dicatat untuk pembersihan manual.
const removeCoverObjectQuietly = async (coverPath, context) => {
  if (!coverPath) return;

  // Drive: kegagalan masuk antrean drive_cleanup_queue (npm run drive:cleanup).
  if (isDrivePath(coverPath)) {
    forgetMedia(coverPath);
    await removeDriveFilesQuietly([fileIdOf(coverPath)], context);
    return;
  }

  try {
    await removeCoverObject(coverPath);
  } catch (error) {
    logOrphan(coverPath, context, error);
  }
};

module.exports = {
  BUCKET,
  CACHE_CONTROL,
  buildCoverPath,
  buildAgendaImagePath,
  buildOrganizationImagePath,
  buildProfileImagePath,
  buildFacilityImagePath,
  buildHomepageImagePath,
  buildPartnerLogoPath,
  buildRectorReportCoverPath,
  buildLpmCoverPath,
  buildCmsImagePath,
  getCoverPublicUrl,
  uploadCoverObject,
  removeCoverObject,
  removeCoverObjectQuietly,
  describeProviderError,
};