const express = require("express");
const requireAdmin = require("../middleware/requireAdmin");
const { requirePage } = require("../middleware/requireModule");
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

// Endpoint CMS: admin utama, atau admin khusus yang diberi halaman terkait. Otorisasi di backend (403),
// bukan sekadar menu yang disembunyikan di frontend.
router.use(requireAdmin, requirePage("halaman-kustom", "menu-navigasi", "footer-website"));
const pagesOnly = requirePage("halaman-kustom");
// Layar Menu perlu membaca daftar halaman; dialog penempatan di Halaman Kustom perlu mengubah item menu.
const pageList = requirePage("halaman-kustom", "menu-navigasi");
const menuItems = requirePage("menu-navigasi", "halaman-kustom");
const menuOnly = requirePage("menu-navigasi");
const footerOnly = requirePage("footer-website");
// Batas laju untuk request yang mengubah data (GET tidak dibatasi di sini).
router.use(cmsWriteLimiter);

// ---------- Halaman ----------
router.get("/pages", pageList, validate(listPagesQuerySchema, "query"), pageController.listPages);
router.post("/pages", pagesOnly, validate(createPageSchema), pageController.createPage);
router.get("/pages/:id", pagesOnly, validate(pageIdParamsSchema, "params"), pageController.getPage);
router.patch("/pages/:id", pagesOnly, validate(pageIdParamsSchema, "params"), validate(updatePageSchema), pageController.updatePage);
router.delete("/pages/:id", pagesOnly, validate(pageIdParamsSchema, "params"), pageController.deletePage);

router.post("/pages/:id/publish", pagesOnly, validate(pageIdParamsSchema, "params"), validate(publishPageSchema), pageController.publishPage);
router.post("/pages/:id/unpublish", pagesOnly, validate(pageIdParamsSchema, "params"), validate(emptyBodySchema), pageController.unpublishPage);
router.post("/pages/:id/restore", pagesOnly, validate(pageIdParamsSchema, "params"), validate(restorePageSchema), pageController.restoreVersion);

router.get("/pages/:id/versions", pagesOnly, validate(pageIdParamsSchema, "params"), pageController.listVersions);
router.get("/pages/:id/versions/:versionNo", pagesOnly, validate(pageVersionParamsSchema, "params"), pageController.getVersion);

router.post(
  "/pages/:id/media",
  pagesOnly,
  cmsMediaUploadLimiter,
  validate(pageIdParamsSchema, "params"),
  uploadCmsImage,
  uploadPageImage
);

// ---------- Menu ----------
router.get("/menu", menuItems, menuController.listMenu);
router.post("/menu", menuItems, validate(createMenuItemSchema), menuController.createMenuItem);
// "/menu/order" harus didaftarkan SEBELUM "/menu/:id".
router.put("/menu/order", menuOnly, validate(reorderMenuSchema), menuController.reorderMenu);
// ---------- Footer ----------
router.get("/footer", footerOnly, footerController.getFooter);
router.put("/footer", footerOnly, validate(saveFooterSchema), footerController.saveFooter);
router.delete("/footer", footerOnly, footerController.resetFooter);

// ---------- Menu ----------
router.post("/menu/sync-defaults", menuOnly, validate(syncDefaultMenuSchema), menuController.syncDefaultMenu);
router.patch("/menu/:id", menuItems, validate(menuIdParamsSchema, "params"), validate(updateMenuItemSchema), menuController.updateMenuItem);
router.delete("/menu/:id", menuItems, validate(menuIdParamsSchema, "params"), menuController.deleteMenuItem);

module.exports = router;
