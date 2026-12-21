// Definisi role admin dan modul yang boleh dikelola tiap role.
//
// "Modul" = satu grup menu di sidebar admin FE (lihat fe/components/admin/admin-nav-data.ts).
// Role hanya kumpulan modul. Untuk menambah/ubah cakupan sebuah role, cukup ubah daftar `modules` di sini.
//
// Role disimpan di kolom admins.role (database). Isi token JWT TIDAK dipercaya untuk role ini,
// jadi perubahan role langsung berlaku tanpa menunggu token lama kedaluwarsa.

const MODULES = Object.freeze({
  BERANDA: "beranda",
  PROFIL: "profil",
  AKADEMIK: "akademik",
  PMB: "pmb",
  KEHIDUPAN_KAMPUS: "kehidupan_kampus",
  ALUMNI: "alumni",
  LPM: "lpm",
  ASISTEN_AI: "asisten_ai",
  LAPORAN_REKTOR: "laporan_rektor",
});

const ALL_MODULES = Object.freeze(Object.values(MODULES));

const ROLES = Object.freeze({
  // Admin master: akses penuh ke semua modul + pengaturan sistem (mis. koneksi Google Drive).
  admin_utama: {
    label: "Admin Utama",
    master: true,
    modules: ALL_MODULES,
  },
  // Admin 1: Profil beserta menu-menunya (Halaman Profil, Struktur Organisasi, Akreditasi, Fasilitas).
  admin_profil: {
    label: "Admin Profil",
    master: false,
    modules: [MODULES.PROFIL],
  },
  // Admin 2: PMB & Pendaftaran beserta menu-menunya.
  admin_pmb: {
    label: "Admin PMB & Pendaftaran",
    master: false,
    modules: [MODULES.PMB],
  },
  // Admin 3: Kehidupan Kampus (UKM, Berita Terkini, Pengumuman, Agenda Acara).
  admin_kehidupan_kampus: {
    label: "Admin Kehidupan Kampus",
    master: false,
    modules: [MODULES.KEHIDUPAN_KAMPUS],
  },
  // Admin 4: Lembaga Penjaminan Mutu (LPM).
  admin_lpm: {
    label: "Admin LPM",
    master: false,
    modules: [MODULES.LPM],
  },
  // Admin 5: Beranda, Knowledge AI Assistant, Laporan Rektor, Tracer Study, dan Akademik.
  admin_beranda: {
    label: "Admin Beranda & Layanan Akademik",
    master: false,
    modules: [
      MODULES.BERANDA,
      MODULES.ASISTEN_AI,
      MODULES.LAPORAN_REKTOR,
      MODULES.ALUMNI,
      MODULES.AKADEMIK,
    ],
  },
});

// Tingkat hak untuk aturan pengelolaan akun: pelaku hanya boleh mengelola akun yang tingkatnya LEBIH RENDAH.
// Akun sederajat (sesama admin_utama) tidak boleh saling mengubah password, hanya milik sendiri lewat password lama.
const roleRank = (role) => (isValidRole(role) ? (ROLES[role].master ? 100 : 10) : 0);

const canManageAccount = (actorRole, targetRole) =>
  isMasterRole(actorRole) && roleRank(actorRole) > roleRank(targetRole);

const ROLE_KEYS = Object.freeze(Object.keys(ROLES));
const MASTER_ROLE = "admin_utama";

const isValidRole = (role) => typeof role === "string" && Object.hasOwn(ROLES, role);

const isMasterRole = (role) => isValidRole(role) && ROLES[role].master === true;

// Role tidak dikenal = tanpa akses (fail closed), bukan akses penuh.
const getRoleModules = (role) => (isValidRole(role) ? [...ROLES[role].modules] : []);

const hasModuleAccess = (role, moduleName) =>
  isMasterRole(role) || getRoleModules(role).includes(moduleName);

const getRoleLabel = (role) => (isValidRole(role) ? ROLES[role].label : "Tidak dikenal");

module.exports = {
  MODULES,
  ALL_MODULES,
  ROLES,
  ROLE_KEYS,
  MASTER_ROLE,
  isValidRole,
  isMasterRole,
  getRoleModules,
  hasModuleAccess,
  getRoleLabel,
  roleRank,
  canManageAccount,
};
