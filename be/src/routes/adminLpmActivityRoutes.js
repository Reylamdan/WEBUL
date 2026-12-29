const express = require("express");
const handlers = require("../controllers/adminLpmActivityController");
const requireAdmin = require("../middleware/requireAdmin");
const { requirePage } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const uploadCoverImage = require("../middleware/uploadCoverImage");
const { coverUploadLimiter } = require("../middleware/rateLimiters");
const {
  idParamsSchema,
  adminListQuerySchema,
  createActivitySchema,
  updateActivitySchema,
} = require("../validators/lpmActivityValidator");

const router = express.Router();

// Semua endpoint khusus admin yang sudah login.
router.use(requireAdmin, requirePage("kegiatan-lpm"));

router.get("/", validate(adminListQuerySchema, "query"), handlers.list);
router.get("/:id", validate(idParamsSchema, "params"), handlers.get);
router.post("/", validate(createActivitySchema), handlers.create);
router.patch(
  "/:id",
  validate(idParamsSchema, "params"),
  validate(updateActivitySchema),
  handlers.update
);
router.delete("/:id", validate(idParamsSchema, "params"), handlers.remove);
router.put(
  "/:id/cover",
  validate(idParamsSchema, "params"),
  coverUploadLimiter,
  uploadCoverImage,
  handlers.putCover
);
router.delete("/:id/cover", validate(idParamsSchema, "params"), handlers.removeCover);

module.exports = router;
