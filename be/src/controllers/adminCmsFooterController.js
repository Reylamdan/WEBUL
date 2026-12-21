const footerService = require("../services/cmsFooterService");

const getFooter = async (req, res) => {
  const data = await footerService.getForAdmin();
  return res.json({ success: true, data });
};

const saveFooter = async (req, res) => {
  const data = await footerService.save(req.body, req.admin.id);
  return res.json({ success: true, message: "Footer berhasil disimpan", data });
};

const resetFooter = async (req, res) => {
  const data = await footerService.reset();
  return res.json({ success: true, message: "Footer dikembalikan ke tampilan bawaan", data });
};

module.exports = { getFooter, saveFooter, resetFooter };
