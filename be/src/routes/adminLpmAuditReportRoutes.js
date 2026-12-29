const express = require("express");
const handlers = require("../controllers/adminLpmAuditReportController");
const requireAdmin = require("../middleware/requireAdmin");
const { requirePage } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const { uploadDocument } = require("../middleware/uploadLpmArchive");
const uploadCoverImage = require("../middleware/uploadCoverImage");
const { regulationUploadLimiter, coverUploadLimiter } = require("../middleware/rateLimiters");
const {
  idParamsSchema,
  adminListQuerySchema,
  createReportSchema,
  updateReportSchema,
} = require("../validators/lpmAuditReportValidator");

const router = express.Router();

// Semua endpoint khusus admin yang sudah login.
router.use(requireAdmin, requirePage("laporan-audit-mutu"));

router.get("/", validate(adminListQuerySchema, "query"), handlers.list);
router.get("/:id", validate(idParamsSchema, "params"), handlers.get);
router.post("/", validate(createReportSchema), handlers.create);

router.patch(
  "/:id",
  validate(idParamsSchema, "params"),
  validate(updateReportSchema),
  handlers.update
);

router.delete("/:id", validate(idParamsSchema, "params"), handlers.remove);

// Upload/ganti dokumen ke Google Drive:
// validasi UUID -> pastikan laporan ada -> rate limiter -> multer -> validasi isi dokumen.
router.put(
  "/:id/document",
  validate(idParamsSchema, "params"),
  handlers.loadRecord,
  regulationUploadLimiter,
  uploadDocument,
  handlers.putDocument
);

router.delete(
  "/:id/document",
  validate(idParamsSchema, "params"),
  handlers.removeDocument
);

router.put(
  "/:id/cover",
  validate(idParamsSchema, "params"),
  coverUploadLimiter,
  uploadCoverImage,
  handlers.putCover
);

router.delete(
  "/:id/cover",
  validate(idParamsSchema, "params"),
  handlers.removeCover
);

module.exports = router;
