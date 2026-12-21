const AppError = require("../utils/AppError");
const { validateAndReencode } = require("../utils/imageValidator");
const { buildCmsImagePath, uploadCoverObject, getCoverPublicUrl } = require("../utils/coverStorage");
const { requirePage } = require("../services/cmsPageService");

// POST /api/admin/cms/pages/:id/media  (multipart, field "image")
// Mengembalikan path yang dibuat server. Path itulah yang disimpan di blok (imagePath);
// URL bebas dari luar tidak diterima oleh validator blok.
const uploadPageImage = async (req, res) => {
  const { id } = req.validated.params;
  await requirePage(id, "cms_pages: cek untuk unggah gambar", "id");

  if (!req.file) throw new AppError("File gambar wajib diisi (field: image)", 400, "FILE_REQUIRED");

  const processed = await validateAndReencode(req.file);
  const imagePath = buildCmsImagePath(id, processed.extension);
  await uploadCoverObject(imagePath, processed.buffer, processed.mimeType);

  return res.status(201).json({
    success: true,
    message: "Gambar berhasil diunggah",
    data: {
      imagePath,
      imageUrl: getCoverPublicUrl(imagePath),
      width: processed.width,
      height: processed.height,
    },
  });
};

module.exports = { uploadPageImage };
