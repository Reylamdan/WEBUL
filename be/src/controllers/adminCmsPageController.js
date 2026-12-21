const pageService = require("../services/cmsPageService");

// Semua handler di sini hanya boleh dicapai lewat adminCmsRoutes (requireAdmin + requireMaster).

const listPages = async (req, res) => {
  const data = await pageService.listPages(req.validated.query);
  return res.json({ success: true, data });
};

const getPage = async (req, res) => {
  const page = await pageService.getPage(req.validated.params.id);
  return res.json({ success: true, data: { page } });
};

const createPage = async (req, res) => {
  const page = await pageService.createPage(req.body, req.admin.id);
  return res.status(201).json({ success: true, message: "Halaman berhasil dibuat", data: { page } });
};

const updatePage = async (req, res) => {
  const page = await pageService.updatePage(req.validated.params.id, req.body, req.admin.id);
  return res.json({ success: true, message: "Draft halaman berhasil disimpan", data: { page } });
};

const deletePage = async (req, res) => {
  await pageService.deletePage(req.validated.params.id);
  return res.json({ success: true, message: "Halaman berhasil dihapus" });
};

const publishPage = async (req, res) => {
  const { page, versionNo, warning } = await pageService.publishPage(
    req.validated.params.id,
    req.body,
    req.admin.id
  );
  const data = { page, versionNo };
  if (warning) data.warning = warning;
  return res.json({ success: true, message: "Halaman berhasil dipublikasikan", data });
};

const unpublishPage = async (req, res) => {
  const page = await pageService.unpublishPage(req.validated.params.id, req.admin.id);
  return res.json({ success: true, message: "Halaman dikembalikan ke draft", data: { page } });
};

const listVersions = async (req, res) => {
  const versions = await pageService.listVersions(req.validated.params.id);
  return res.json({ success: true, data: { versions } });
};

const getVersion = async (req, res) => {
  const { id, versionNo } = req.validated.params;
  const version = await pageService.getVersion(id, versionNo);
  return res.json({ success: true, data: { version } });
};

const restoreVersion = async (req, res) => {
  const page = await pageService.restoreVersion(req.validated.params.id, req.body, req.admin.id);
  return res.json({
    success: true,
    message: "Versi dimuat ke draft. Publikasikan agar tampil ke pengunjung",
    data: { page },
  });
};

module.exports = {
  listPages,
  getPage,
  createPage,
  updatePage,
  deletePage,
  publishPage,
  unpublishPage,
  listVersions,
  getVersion,
  restoreVersion,
};
