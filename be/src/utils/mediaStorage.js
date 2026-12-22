// Penyimpanan GAMBAR & VIDEO di Google Drive.
//
// File di Drive tetap PRIVAT. Pengunjung membacanya lewat backend: GET /api/media/<fileId>.
// Nilai yang disimpan di database (kolom *_path / public_id):
//   gdrive/<modul>/<id pemilik>/<fileId Drive>
// Setiap file ditandai appProperties.media = "image" | "video". Route /api/media HANYA melayani
// file bertanda itu, sehingga dokumen (akreditasi, regulasi, LPM) tidak bisa dibuka lewat route ini.
const crypto = require("crypto");
const env = require("../config/env");
const drive = require("../services/googleDriveService");

const PREFIX = "gdrive/";
const PATH_PATTERN = /^gdrive\/[a-z0-9_-]+\/[A-Za-z0-9_-]+\/([A-Za-z0-9_-]+)$/;
const FOLDERS = { image: "media-gambar", video: "media-video" };
const INFO_TTL_MS = 5 * 60 * 1000;
const INFO_MAX_ENTRIES = 2000;
const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const infoCache = new Map();

const isDrivePath = (value) => typeof value === "string" && PATH_PATTERN.test(value);
const fileIdOf = (value) => (isDrivePath(value) ? PATH_PATTERN.exec(value)[1] : null);

// Alamat dasar URL media. Frontend memakai URL ini langsung di <img>/<video>, jadi harus absolut.
// Development tanpa BACKEND_PUBLIC_URL: localhost. Production WAJIB mengisi BACKEND_PUBLIC_URL
// bila frontend dan API berbeda domain.
const mediaUrl = (value) => {
  const fileId = fileIdOf(value);
  if (!fileId) return null;
  const base = env.backendPublicUrl || (env.isProduction ? "" : `http://localhost:${env.port}`);
  return `${base}/api/media/${fileId}`;
};

// Unggah satu gambar/video. Mengembalikan path untuk disimpan di database. Nama file selalu dibuat server.
const uploadMedia = async ({ kind, moduleName, ownerId, buffer, mimeType }) => {
  const parentId = await drive.ensureFolder(`${FOLDERS[kind]}-${moduleName}`);
  const file = await drive.uploadFile({
    name: `${String(ownerId).slice(0, 8)}__${crypto.randomUUID()}.${EXTENSIONS[mimeType] || "bin"}`,
    mimeType,
    buffer,
    parentId,
    appProperties: { media: kind, category: moduleName, recordId: String(ownerId) },
  });
  return `${PREFIX}${moduleName}/${ownerId}/${file.id}`;
};

const forgetMedia = (value) => infoCache.delete(fileIdOf(value));

const removeMedia = async (value) => {
  forgetMedia(value);
  await drive.removeFile(fileIdOf(value));
};

// Info file untuk route publik. null = bukan media aplikasi / sudah dihapus.
const getMediaInfo = async (fileId) => {
  const cached = infoCache.get(fileId);
  if (cached && cached.expiresAt > Date.now()) return cached.info;

  let meta;
  try {
    meta = await drive.getFileMetadata(fileId);
  } catch (error) {
    if (error && error.status === 404) return null;
    throw error;
  }

  const marks = (meta && meta.appProperties) || {};
  if (!meta || meta.trashed || marks.app !== "lia-be" || !FOLDERS[marks.media]) return null;

  const size = Number(meta.size);
  const info = { mimeType: meta.mimeType, size: Number.isFinite(size) ? size : null };
  if (infoCache.size >= INFO_MAX_ENTRIES) infoCache.delete(infoCache.keys().next().value);
  infoCache.set(fileId, { info, expiresAt: Date.now() + INFO_TTL_MS });
  return info;
};

module.exports = {
  EXTENSIONS,
  isDrivePath,
  fileIdOf,
  mediaUrl,
  uploadMedia,
  removeMedia,
  forgetMedia,
  getMediaInfo,
};
