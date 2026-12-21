const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { requireMaster } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const { adminPasswordLimiter, passwordFailureLimiter } = require("../middleware/rateLimiters");
const {
  uuidParam,
  setPasswordSchema,
  changeOwnPasswordSchema,
  emptyBodySchema,
} = require("../validators/authValidator");
const {
  listAccounts,
  setPassword,
  createTemporaryPassword,
  changeOwnPassword,
} = require("../controllers/adminAccountController");

const router = express.Router();

// SEMUA endpoint di sini khusus admin_utama. Otorisasi di backend (403 untuk role lain),
// bukan sekadar tombol yang disembunyikan di frontend.
router.use(requireAdmin, requireMaster);

router.get("/", listAccounts);

// Ganti password sendiri: wajib password lama (diverifikasi bcrypt). Didaftarkan sebelum "/:id/...".
router.put("/me/password", passwordFailureLimiter, validate(changeOwnPasswordSchema), changeOwnPassword);

router.put("/:id/password", adminPasswordLimiter, validate(uuidParam, "params"),
  validate(setPasswordSchema), (req, res, next) => { req.params.id = req.validated.params.id; next(); }, setPassword);
router.post("/:id/temporary-password", adminPasswordLimiter, validate(uuidParam, "params"),
  validate(emptyBodySchema), (req, res, next) => { req.params.id = req.validated.params.id; next(); }, createTemporaryPassword);

module.exports = router;
