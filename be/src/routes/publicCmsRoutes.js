const express = require("express");
const validate = require("../middleware/validate");
const { publicPageSlugParamsSchema } = require("../validators/cmsValidator");
const { getPublicPage, getPublicMenu } = require("../controllers/publicCmsController");

const router = express.Router();

// Dipasang di routes/index.js pada root /api: /api/pages/:slug dan /api/menu
router.get("/pages/:slug", validate(publicPageSlugParamsSchema, "params"), getPublicPage);
router.get("/menu", getPublicMenu);

module.exports = router;
