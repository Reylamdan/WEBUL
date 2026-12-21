const multer = require("multer");
const AppError = require("../utils/AppError");
const { MAX_FILE_SIZE, isSupportedUpload } = require("../utils/imageValidator");

// Upload gambar blok halaman CMS. Sama seperti uploadCoverImage, tetapi nama field-nya "image".
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 0,
    parts: 1,
  },
  fileFilter: (req, file, callback) => {
    if (!isSupportedUpload(file.mimetype, file.originalname)) {
      return callback(
        new AppError(
          "Format file tidak didukung. Gunakan gambar JPEG, PNG, atau WebP",
          415,
          "UNSUPPORTED_FILE_TYPE"
        )
      );
    }
    return callback(null, true);
  },
});

// Multer melempar MulterError, bukan AppError; dipetakan agar tidak berakhir sebagai HTTP 500.
const uploadCmsImage = (req, res, next) => {
  upload.single("image")(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(new AppError("Ukuran file maksimal 5 MB", 413, "FILE_TOO_LARGE"));
      }
      return next(
        new AppError("Hanya satu file dengan field image yang diizinkan", 400, "VALIDATION_ERROR")
      );
    }

    return next(error);
  });
};

module.exports = uploadCmsImage;
