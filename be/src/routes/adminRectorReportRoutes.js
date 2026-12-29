const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { requirePage } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const uploadCoverImage = require("../middleware/uploadCoverImage");
const { coverUploadLimiter } = require("../middleware/rateLimiters");
const {
  idParamSchema,
  listQuerySchema,
  updateRectorReportSettingsSchema,
  createRectorReportSchema,
  updateRectorReportSchema,
} = require("../validators/rectorReportValidator");
const {
  getSettings,
  updateSettings,
  listReports,
  getReport,
  createReport,
  updateReport,
  deleteReport,
  putReportCover,
  deleteReportCover,
} = require("../controllers/adminRectorReportController");

const router = express.Router();

router.use(requireAdmin, requirePage("laporan-tahunan-rektor"));

// Settings
router.get("/settings", getSettings);
router.put("/settings", validate(updateRectorReportSettingsSchema), updateSettings);

// Reports CRUD
router.get("/", validate(listQuerySchema, "query"), listReports);
router.get("/:id", validate(idParamSchema, "params"), getReport);
router.post("/", validate(createRectorReportSchema), createReport);
router.patch("/:id", validate(idParamSchema, "params"), validate(updateRectorReportSchema), updateReport);
router.delete("/:id", validate(idParamSchema, "params"), deleteReport);
router.put("/:id/cover", validate(idParamSchema, "params"), coverUploadLimiter, uploadCoverImage, putReportCover);
router.delete("/:id/cover", validate(idParamSchema, "params"), deleteReportCover);

module.exports = router;

