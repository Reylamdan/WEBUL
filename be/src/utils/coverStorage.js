const crypto = require("crypto");
const supabase = require("../config/supabase");
const cloudinaryConfig = require("../config/cloudinary");
const AppError = require("./AppError");

// ---------------------------------------------------------------------------------------------
// Penyimpanan GAMBAR (cover berita, agenda, struktur organisasi, profil, fasilitas, beranda, CMS).
//
// Semua unggahan BARU disimpan di Cloudinary. Nilai yang disimpan di kolom *_path database adalah
// public_id Cloudinary yang dibuat server:
//   {rootFolder}/images/{modul}/{id}/{uuid}
// Gambar LAMA yang masih berupa path Supabase Storage (mis. "covers/<id>/<uuid>.jpg") tetap bisa
// ditampilkan dan dihapus, sehingga tidak perlu migrasi data. Pembeda: public_id Cloudinary selalu
// diawali "{rootFolder}/images/".
// ---------------------------------------------------------------------------------------------
const BUCKET = "news-images"; // hanya untuk gambar lama di Supabase
const CACHE_CONTROL = "31536000"; // satu tahun (gambar lama Supabase)
const UPLOAD_TIMEOUT_MS = 60_000;
const DESTROY_TIMEOUT_MS = 30_000;
const DELIVERY_TRANSFORM = "f_auto,q_auto";

const IMAGE_PREFIX = () => `${cloudinaryConfig.rootFolder}/images/`;

const isCloudinaryImageId = (value) =>
  typeof value === "string" && value.startsWith(IMAGE_PREFIX());

// public_id selalu dibuat server. Nama file dari pengguna tidak pernah dipakai.
// Argumen `extension` dipertahankan agar pemanggil lama tetap kompatibel; Cloudinary tidak
// memakai ekstensi pada public_id.
const buildImageId = (moduleName, ownerId) =>
  `${IMAGE_PREFIX()}${moduleName}/${ownerId}/${crypto.randomUUID()}`;

const buildCoverPath = (newsId) => buildImageId("news", newsId);

// Gambar agenda acara.
const buildAgendaImagePath = (eventId) => buildImageId("agenda", eventId);

const buildOrganizationImagePath = (unitId) => buildImageId("organization", unitId);

const buildProfileImagePath = (section) => buildImageId("profile", section);

const buildFacilityImagePath = (facilityId) => buildImageId("facilities", facilityId);

const buildHomepageImagePath = (photoId) => buildImageId("homepage", photoId);

// Gambar halaman CMS buatan admin utama. pageId dipakai agar objek mudah dilacak per halaman.
const buildCmsImagePath = (pageId) => buildImageId("cms", pageId);

const getCoverPublicUrl = (coverPath) => {
  if (!coverPath) return null;
  if (isCloudinaryImageId(coverPath)) {
    if (!cloudinaryConfig.cloudName) return null;
    return `https://res.cloudinary.com/${cloudinaryConfig.cloudName}/image/upload/${DELIVERY_TRANSFORM}/${coverPath}`;
  }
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

// Mengunggah buffer gambar (sudah divalidasi & di-encode ulang) ke Cloudinary lewat upload_stream.
// `coverPath` adalah public_id dari salah satu builder di atas.
const uploadCoverObject = async (coverPath, buffer) => {
  if (!cloudinaryConfig.isConfigured()) throw cloudinaryConfig.notConfigured();
  if (!isCloudinaryImageId(coverPath)) {
    throw new AppError("Path gambar tidak valid", 500, "INVALID_STORAGE_PATH");
  }

  let result;
  try {
    const client = cloudinaryConfig.getClient();
    result = await new Promise((resolve, reject) => {
      const stream = client.uploader.upload_stream(
        {
          public_id: coverPath,
          asset_folder: coverPath.slice(0, coverPath.lastIndexOf("/")),
          resource_type: "image",
          type: "upload",
          overwrite: false,
          unique_filename: false,
          use_filename: false,
          tags: ["universitas-lia-image"],
          timeout: UPLOAD_TIMEOUT_MS,
        },
        (error, response) => (error ? reject(error) : resolve(response))
      );
      stream.on("error", reject);
      stream.end(buffer);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw storageError("gambar: upload Cloudinary", error);
  }

  if (
    !result ||
    result.public_id !== coverPath ||
    typeof result.secure_url !== "string" ||
    !result.secure_url.startsWith("https://")
  ) {
    console.error(`[ORPHAN] cloudinary:${coverPath} (gambar: respons upload tidak valid)`);
    await removeCoverObjectQuietly(coverPath, "uploadCoverObject: respons upload tidak valid");
    throw storageError("gambar: respons upload tidak valid", null);
  }

  return {
    publicId: result.public_id,
    url: result.secure_url,
    width: Number.isInteger(result.width) ? result.width : null,
    height: Number.isInteger(result.height) ? result.height : null,
    bytes: Number.isInteger(result.bytes) ? result.bytes : buffer.length,
  };
};

// Gambar Cloudinary dihapus lewat destroy; gambar lama (path Supabase) tetap dihapus dari bucket lama.
const removeCoverObject = async (coverPath) => {
  if (!coverPath) return;

  if (isCloudinaryImageId(coverPath)) {
    const client = cloudinaryConfig.getClient();
    const response = await client.uploader.destroy(coverPath, {
      resource_type: "image",
      type: "upload",
      invalidate: true,
      timeout: DESTROY_TIMEOUT_MS,
    });
    const outcome = response && response.result;
    if (outcome !== "ok" && outcome !== "not found") {
      throw new Error("Cloudinary destroy gambar: hasil tidak dikenali");
    }
    return;
  }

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
  buildCmsImagePath,
  getCoverPublicUrl,
  uploadCoverObject,
  isCloudinaryImageId,
  removeCoverObject,
  removeCoverObjectQuietly,
  describeProviderError,
};