const express = require("express");
const {
  summary,
  listFilters,
  listSubmissions,
  listSubmissionIds,
  exportSubmissions,
  deleteSubmission,
} = require("../controllers/adminTracerStudyController");
const requireAdmin = require("../middleware/requireAdmin");
const { requireModule } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const {
  submissionIdParamsSchema,
  listSubmissionsQuerySchema,
  submissionIdsQuerySchema,
  exportSubmissionsSchema,
} = require("../validators/tracerStudyAdminValidator");

const router = express.Router();

// SEMUA endpoint di router ini khusus admin yang sudah login (dipasang di level router).
// Modul "alumni" dimiliki Admin Utama dan admin yang mengurus Tracer Study.
router.use(requireAdmin, requireModule("alumni"));

// Tidak ada endpoint tambah/ubah/import: data hanya masuk dari form alumni di halaman user.
router.get("/filters", listFilters);
router.get("/summary", validate(submissionIdsQuerySchema, "query"), summary);
router.get("/submissions", validate(listSubmissionsQuerySchema, "query"), listSubmissions);
router.get("/submissions/ids", validate(submissionIdsQuerySchema, "query"), listSubmissionIds);
router.post("/export", validate(exportSubmissionsSchema), exportSubmissions);
router.delete("/submissions/:id", validate(submissionIdParamsSchema, "params"), deleteSubmission);

module.exports = router;
