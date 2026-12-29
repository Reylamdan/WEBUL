const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { ASSIGNABLE_PAGES, isMasterRole } = require("../config/adminRoles");

const forbidden = (message = "Anda tidak memiliki akses ke halaman ini") =>
  new AppError(message, 403, "FORBIDDEN");

// req.admin.pages diisi requireAdmin dari database pada SETIAP request.
const canOpen = (admin, pages) =>
  Boolean(admin) && (isMasterRole(admin.role) || pages.some((page) => admin.pages?.includes(page)));

// Dipasang SETELAH requireAdmin:
//   router.use(requireAdmin, requirePage("akreditasi"));
// Admin utama selalu lolos. Role lain lolos bila memiliki SALAH SATU halaman yang disebut.
const requirePage = (...pages) => {
  if (!pages.length || pages.some((page) => !ASSIGNABLE_PAGES.includes(page))) {
    // Salah ketik nama halaman harus ketahuan saat server start, bukan diam-diam membuka/menutup akses.
    throw new Error(`requirePage: halaman tidak dikenal "${pages.join(", ")}"`);
  }

  return (req, res, next) => (canOpen(req.admin, pages) ? next() : next(forbidden()));
};

// Hanya admin utama (pengaturan tingkat sistem, mis. koneksi Google Drive).
const requireMaster = (req, res, next) => {
  if (!req.admin || !isMasterRole(req.admin.role)) {
    return next(forbidden("Hanya Admin Utama yang dapat melakukan tindakan ini"));
  }
  return next();
};

// Video dipakai lintas halaman. Hak aksesnya mengikuti halaman pemilik konten induknya.
const VIDEO_OWNER_PAGES = Object.freeze({
  news: "berita-terkini",
  announcements: "pengumuman",
  "homepage-videos": "beranda",
});

// Untuk rute /:module/:recordId (jenis konten ada di URL).
const requireVideoModuleAccess = (req, res, next) => {
  if (req.admin && isMasterRole(req.admin.role)) return next();

  const owner = VIDEO_OWNER_PAGES[String(req.params.module || "").trim().toLowerCase()];
  if (!owner || !canOpen(req.admin, [owner])) {
    return next(forbidden());
  }
  return next();
};

// Untuk rute /id/:id (modul tidak ada di URL, dilihat dari baris media_videos).
// Pasang SETELAH validate(videoIdParamSchema, "params").
const requireVideoIdAccess = async (req, res, next) => {
  if (req.admin && isMasterRole(req.admin.role)) return next();

  const { data, error } = await supabase
    .from("media_videos")
    .select("owner_module")
    .eq("id", req.validated.params.id)
    .maybeSingle();

  if (error) throwDbError("requireVideoIdAccess: ambil video", error);

  // Video tidak ada: biarkan controller menjawab 404 yang sama untuk semua role.
  if (!data) return next();

  const owner = VIDEO_OWNER_PAGES[data.owner_module];
  if (!owner || !canOpen(req.admin, [owner])) {
    return next(forbidden());
  }
  return next();
};

module.exports = {
  requirePage,
  requireMaster,
  requireVideoModuleAccess,
  requireVideoIdAccess,
};
