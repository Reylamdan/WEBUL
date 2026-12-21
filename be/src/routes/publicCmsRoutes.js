const express = require("express");
const validate = require("../middleware/validate");
const { publicPageSlugParamsSchema } = require("../validators/cmsValidator");
const { getPublicPage, getPublicMenu, getPublicFooter } = require("../controllers/publicCmsController");

const router = express.Router();

// Dipasang di routes/index.js pada root /api: /api/pages/:slug, /api/menu, dan /api/footer
router.get("/pages/:slug", validate(publicPageSlugParamsSchema, "params"), getPublicPage);
router.get("/menu", getPublicMenu);
router.get("/footer", getPublicFooter);

module.exports = router;
