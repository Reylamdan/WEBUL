const express = require("express");
const { serveMedia } = require("../controllers/mediaController");
const { mediaStreamLimiter } = require("../middleware/rateLimiters");

const router = express.Router();

// Publik: gambar & video yang tampil di website.
router.get("/:fileId", mediaStreamLimiter, serveMedia);

module.exports = router;
