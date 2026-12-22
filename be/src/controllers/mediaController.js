// GET /api/media/:fileId  -> mengalirkan gambar/video dari Google Drive (mendukung Range untuk video).
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const AppError = require("../utils/AppError");
const drive = require("../services/googleDriveService");
const { EXTENSIONS, getMediaInfo } = require("../utils/mediaStorage");

const FILE_ID = /^[A-Za-z0-9_-]{5,200}$/;
const SINGLE_RANGE = /^bytes=(\d+-\d*|-\d+)$/;

const notFound = () => new AppError("Media tidak ditemukan", 404, "MEDIA_NOT_FOUND");
const storageError = (error) => {
  console.error(`[STORAGE] media Drive gagal: ${(error && error.message) || error}`);
  return new AppError("Terjadi kesalahan pada penyimpanan media", 502, "STORAGE_ERROR");
};

const serveMedia = async (req, res) => {
  const { fileId } = req.params;
  if (!FILE_ID.test(fileId)) throw notFound();

  let info;
  try {
    info = await getMediaInfo(fileId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw storageError(error);
  }
  if (!info || !EXTENSIONS[info.mimeType]) throw notFound();

  const etag = `"${fileId}"`;
  const headers = {
    // Frontend berada di origin lain; tanpa ini helmet membuat browser memblokir gambar/video.
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Cache-Control": "public, max-age=86400",
    ETag: etag,
  };

  if (req.headers["if-none-match"] === etag) return res.status(304).set(headers).end();

  Object.assign(headers, {
    "Content-Type": info.mimeType,
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
  });

  if (req.method === "HEAD") {
    if (info.size !== null) headers["Content-Length"] = String(info.size);
    return res.status(200).set(headers).end();
  }

  const range = SINGLE_RANGE.test(String(req.headers.range || "")) ? req.headers.range : undefined;
  const abort = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) abort.abort();
  });

  let upstream;
  try {
    upstream = await drive.downloadFile(fileId, { range, signal: abort.signal });
  } catch (error) {
    if (abort.signal.aborted) return undefined;
    if (error && error.status === 404) throw notFound();
    if (error && error.status === 416) {
      if (info.size !== null) res.setHeader("Content-Range", `bytes */${info.size}`);
      throw new AppError("Rentang file tidak valid", 416, "RANGE_NOT_SATISFIABLE");
    }
    if (error instanceof AppError) throw error;
    throw storageError(error);
  }

  res.set(headers).status(upstream.status === 206 ? 206 : 200);
  for (const name of ["content-length", "content-range"]) {
    const value = upstream.headers.get(name);
    if (value) res.setHeader(name, value);
  }

  try {
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch (error) {
    if (!abort.signal.aborted) console.error(`[STORAGE] streaming media terputus: ${error.message}`);
    res.destroy();
  }
  return undefined;
};

module.exports = { serveMedia };
