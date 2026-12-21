const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { requireMaster } = require("../middleware/requireModule");
const validate = require("../middleware/validate");
const { cmsWriteLimiter, cmsMediaUploadLimiter } = require("../middleware/rateLimiters");
const uploadCmsImage = require("../middleware/uploadCmsImage");
const {
  pageIdParamsSchema,
  pageVersionParamsSchema,
  menuIdParamsSchema,
  listPagesQuerySchema,
  createPageSchema,
  updatePageSchema,
  publishPageSchema,
  restorePageSchema,
  emptyBodySchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  reorderMenuSchema,
  syncDefaultMenuSchema,
} = require("../validators/cmsValidator");
const pageController = require("../controllers/adminCmsPageController");
const menuController = require("../controllers/adminCmsMenuController");
const footerController = require("../controllers/adminCmsFooterController");
const { saveFooterSchema } = require("../validators/cmsFooterValidator");
const { uploadPageImage } = require("../controllers/adminCmsMediaController");

const router = express.Router();

// SEMUA endpoint CMS khusus admin_utama. Otorisasi di backend (403 untuk role lain),
// bukan sekadar menu yang disembunyikan di frontend.
router.use(requireAdmin, requireMaster);
// Batas laju untuk request yang mengubah data (GET tidak dibatasi di sini).
router.use(cmsWriteLimiter);

// ---------- Halaman ----------
router.get("/pages", validate(listPagesQuerySchema, "query"), pageController.listPages);
router.post("/pages", validate(createPageSchema), pageController.createPage);
router.get("/pages/:id", validate(pageIdParamsSchema, "params"), pageController.getPage);
router.patch("/pages/:id", validate(pageIdParamsSchema, "params"), validate(updatePageSchema), pageController.updatePage);
router.delete("/pages/:id", validate(pageIdParamsSchema, "params"), pageController.deletePage);

router.post("/pages/:id/publish", validate(pageIdParamsSchema, "params"), validate(publishPageSchema), pageController.publishPage);
router.post("/pages/:id/unpublish", validate(pageIdParamsSchema, "params"), validate(emptyBodySchema), pageController.unpublishPage);
router.post("/pages/:id/restore", validate(pageIdParamsSchema, "params"), validate(restorePageSchema), pageController.restoreVersion);

router.get("/pages/:id/versions", validate(pageIdParamsSchema, "params"), pageController.listVersions);
router.get("/pages/:id/versions/:versionNo", validate(pageVersionParamsSchema, "params"), pageController.getVersion);

router.post(
  "/pages/:id/media",
  cmsMediaUploadLimiter,
  validate(pageIdParamsSchema, "params"),
  uploadCmsImage,
  uploadPageImage
);

// ---------- Menu ----------
router.get("/menu", menuController.listMenu);
router.post("/menu", validate(createMenuItemSchema), menuController.createMenuItem);
// "/menu/order" harus didaftarkan SEBELUM "/menu/:id".
router.put("/menu/order", validate(reorderMenuSchema), menuController.reorderMenu);
// ---------- Footer ----------
router.get("/footer", footerController.getFooter);
router.put("/footer", validate(saveFooterSchema), footerController.saveFooter);
router.delete("/footer", footerController.resetFooter);

// ---------- Menu ----------
router.post("/menu/sync-defaults", validate(syncDefaultMenuSchema), menuController.syncDefaultMenu);
router.patch("/menu/:id", validate(menuIdParamsSchema, "params"), validate(updateMenuItemSchema), menuController.updateMenuItem);
router.delete("/menu/:id", validate(menuIdParamsSchema, "params"), menuController.deleteMenuItem);

module.exports = router;
