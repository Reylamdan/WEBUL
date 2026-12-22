const express = require("express");
const {
  listNewsCategories,
  listLatestNews,
  listPublicNews,
  getPublicNews,
} = require("../controllers/publicNewsController");
const validate = require("../middleware/validate");
const { publicListNewsQuerySchema, newsSlugParamsSchema } = require("../validators/newsValidator");

const router = express.Router();

// Endpoint publik terbuka untuk semua pengunjung tanpa login. Hanya GET, dan hanya berita published.
// URUTAN PENTING: "/latest" dan "/categories" harus didaftarkan sebelum "/:slug", kalau tidak "latest" dianggap slug.
router.get("/categories", listNewsCategories);
router.get("/latest", listLatestNews);
router.get("/", validate(publicListNewsQuerySchema, "query"), listPublicNews);
router.get("/:slug", validate(newsSlugParamsSchema, "params"), getPublicNews);

module.exports = router;
