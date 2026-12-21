const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { MODULES, isMasterRole, hasModuleAccess } = require("../config/adminRoles");

const forbidden = (message = "Anda tidak memiliki akses ke modul ini") =>
  new AppError(message, 403, "FORBIDDEN");

// Dipasang SETELAH requireAdmin (butuh req.admin.role):
//   router.use(requireAdmin, requireModule("profil"));
// Admin utama selalu lolos. Role lain hanya lolos bila modul tercantum di config/adminRoles.js.
const requireModule = (moduleName) => {
  if (!Object.values(MODULES).includes(moduleName)) {
    // Salah ketik nama modul harus ketahuan saat server start, bukan diam-diam membuka/menutup akses.
    throw new Error(`requireModule: modul tidak dikenal "${moduleName}"`);
  }

  return (req, res, next) => {
    if (!req.admin || !hasModuleAccess(req.admin.role, moduleName)) {
      return next(forbidden());
    }
    return next();
  };
};

// Hanya admin utama (pengaturan tingkat sistem, mis. koneksi Google Drive).
const requireMaster = (req, res, next) => {
  if (!req.admin || !isMasterRole(req.admin.role)) {
    return next(forbidden("Hanya Admin Utama yang dapat melakukan tindakan ini"));
  }
  return next();
};

// Video dipakai lintas modul. Hak aksesnya mengikuti modul pemilik konten induknya.
const VIDEO_OWNER_MODULES = Object.freeze({
  news: MODULES.KEHIDUPAN_KAMPUS,
  announcements: MODULES.KEHIDUPAN_KAMPUS,
  "homepage-videos": MODULES.BERANDA,
});

// Untuk rute /:module/:recordId (modul ada di URL).
const requireVideoModuleAccess = (req, res, next) => {
  if (req.admin && isMasterRole(req.admin.role)) return next();

  const owner = VIDEO_OWNER_MODULES[String(req.params.module || "").trim().toLowerCase()];
  if (!owner || !req.admin || !hasModuleAccess(req.admin.role, owner)) {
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

  const owner = VIDEO_OWNER_MODULES[data.owner_module];
  if (!owner || !req.admin || !hasModuleAccess(req.admin.role, owner)) {
    return next(forbidden());
  }
  return next();
};

module.exports = {
  requireModule,
  requireMaster,
  requireVideoModuleAccess,
  requireVideoIdAccess,
};
