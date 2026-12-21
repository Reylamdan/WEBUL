const service = require("../services/tracerStudyAdminService");

// Admin hanya MELIHAT dan MENGUNDUH data yang dikirim alumni lewat form di halaman user.

// GET /api/admin/tracer-study/filters
const listFilters = async (req, res) => {
  const data = await service.listFilters();
  return res.json({ success: true, data });
};

// GET /api/admin/tracer-study/summary?year=&program=  (statistik dari kiriman alumni saja)
const summary = async (req, res) => {
  const { year, program } = req.validated.query;
  const data = await service.getSummary({ year, program });
  return res.json({ success: true, data });
};

// GET /api/admin/tracer-study/submissions?year=&program=&q=&page=&limit=
const listSubmissions = async (req, res) => {
  const data = await service.listSubmissions(req.validated.query);
  return res.json({ success: true, data });
};

// GET /api/admin/tracer-study/submissions/ids?year=&program=&q=
const listSubmissionIds = async (req, res) => {
  const data = await service.listSubmissionIds(req.validated.query);
  return res.json({ success: true, data });
};

// POST /api/admin/tracer-study/export  { ids: [...] }
// POST karena daftar id bisa panjang; tidak mengubah data apa pun.
const exportSubmissions = async (req, res) => {
  const data = await service.exportSubmissions(req.body);
  return res.json({ success: true, data });
};

// DELETE /api/admin/tracer-study/submissions/:id
const deleteSubmission = async (req, res) => {
  await service.deleteSubmission(req.validated.params.id);
  return res.json({ success: true, message: "Data kiriman alumni berhasil dihapus" });
};

module.exports = { summary, listFilters, listSubmissions, listSubmissionIds, exportSubmissions, deleteSubmission };
