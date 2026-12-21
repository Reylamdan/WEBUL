const pageService = require("../services/cmsPageService");
const menuService = require("../services/cmsMenuService");
const footerService = require("../services/cmsFooterService");

// GET /api/pages/:slug : hanya halaman published (selain itu 404, tanpa membocorkan draft).
const getPublicPage = async (req, res) => {
  const page = await pageService.getPublishedPageBySlug(req.validated.params.slug);
  return res.json({ success: true, data: { page } });
};

// GET /api/menu : pohon menu dinamis yang sudah di-resolve (href final, hanya halaman terbit).
const getPublicMenu = async (req, res) => {
  const menu = await menuService.getPublicMenu();
  return res.json({ success: true, data: menu });
};

// GET /api/footer : konfigurasi footer yang diatur admin ({ configured: false } = pakai footer bawaan).
const getPublicFooter = async (req, res) => {
  const footer = await footerService.getPublic();
  return res.json({ success: true, data: footer });
};

module.exports = { getPublicPage, getPublicMenu, getPublicFooter };
