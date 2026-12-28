const service = require("../services/lpmActivityService");
const AppError = require("../utils/AppError");
const { validateAndReencode } = require("../utils/imageValidator");
const {
  buildLpmCoverPath,
  uploadCoverObject,
  removeCoverObjectQuietly,
} = require("../utils/coverStorage");

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const list = asyncHandler(async (req, res) => {
  const data = await service.adminList(req.validated.query);
  res.json({ success: true, data });
});

const get = asyncHandler(async (req, res) => {
  const activity = await service.adminGet(req.validated.params.id);
  res.json({ success: true, data: { activity } });
});

const create = asyncHandler(async (req, res) => {
  const activity = await service.adminCreate(req.body);
  res.status(201).json({ success: true, data: { activity } });
});

const update = asyncHandler(async (req, res) => {
  const activity = await service.adminUpdate(req.validated.params.id, req.body);
  res.json({ success: true, data: { activity } });
});

const remove = asyncHandler(async (req, res) => {
  await service.adminDelete(req.validated.params.id);
  res.json({ success: true, message: "Kegiatan LPM berhasil dihapus" });
});

// PUT /api/admin/lpm-activities/:id/cover  (multipart, field "cover")
const putCover = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  if (!req.file) throw new AppError("File gambar wajib diisi", 400, "FILE_REQUIRED");

  await service.findForCover(id);
  const processed = await validateAndReencode(req.file);
  const newPath = await uploadCoverObject(
    buildLpmCoverPath(service.MODULE_KEY, id),
    processed.buffer,
    processed.mimeType
  );

  let activity;
  try {
    activity = await service.adminSetCover(id, newPath);
  } catch (err) {
    await removeCoverObjectQuietly(newPath, "putLpmActivityCover: kompensasi");
    throw err;
  }

  res.json({ success: true, data: { activity } });
});

const removeCover = asyncHandler(async (req, res) => {
  const activity = await service.adminRemoveCover(req.validated.params.id);
  res.json({ success: true, data: { activity } });
});

module.exports = { list, get, create, update, remove, putCover, removeCover };
