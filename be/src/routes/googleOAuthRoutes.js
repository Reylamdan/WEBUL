const express = require("express");
const { getStatus, connect, callback, disconnect } = require("../controllers/googleOAuthController");
const requireAdmin = require("../middleware/requireAdmin");
const { requireMaster } = require("../middleware/requireModule");
const { googleOAuthLimiter } = require("../middleware/rateLimiters");

const router = express.Router();

// Callback dipanggil browser setelah Google mengarahkan kembali: tidak membawa header Authorization, jadi
// TIDAK memakai requireAdmin. Keamanannya = state acak sekali pakai yang terikat ke admin pembuatnya.
router.get("/callback", googleOAuthLimiter, callback);

// Status boleh dilihat semua admin aktif (admin modul yang mengunggah dokumen perlu tahu Drive terhubung atau tidak).
// Menghubungkan/memutuskan Drive adalah pengaturan seluruh sistem: hanya Admin Utama.
router.get("/status", requireAdmin, getStatus);
router.post("/connect", requireAdmin, requireMaster, googleOAuthLimiter, connect);
router.post("/disconnect", requireAdmin, requireMaster, googleOAuthLimiter, disconnect);

module.exports = router;
