// Definisi role admin dan modul yang boleh dikelola tiap role.
//
// "Modul" = satu grup menu di sidebar admin FE (lihat fe/components/admin/admin-nav-data.ts).
// Role hanya kumpulan modul. Untuk menambah/ubah cakupan sebuah role, cukup ubah daftar `modules` di sini.
//
// Akses ditegakkan PER HALAMAN (daftar PAGES). Role bawaan = semua halaman dari modulnya.
// Role "admin_custom" = daftar halaman dipilih admin utama (kolom admins.page_access).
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
  // Admin buatan admin utama: tidak punya modul tetap, halamannya dipilih per akun.
  admin_custom: {
    label: "Admin Khusus",
    master: false,
    modules: [],
  },
});

// Satu entri = satu menu di sidebar admin FE. `key` HARUS sama dengan `id` di admin-nav-data.ts.
// Halaman "Akun & Password Admin" sengaja TIDAK ada di sini: hanya admin utama, tidak bisa diberikan.
const PAGE_GROUPS = Object.freeze({
  beranda: ["beranda"],
  profil: ["profil-halaman", "struktur-organisasi", "akreditasi", "fasilitas"],
  akademik: ["kalender-akademik", "kurikulum"],
  pmb: ["periode-pendaftaran", "biaya-kuliah", "rpl", "cara-pembayaran", "pengunduran-diri", "mahasiswa-asing"],
  kehidupan_kampus: ["ukm", "berita-terkini", "pengumuman", "agenda-acara"],
  alumni: ["tracer-study", "data-alumni"],
  lpm: ["kegiatan-lpm", "laporan-audit-mutu", "laporan-rtm-rtl", "manajemen-arsip", "benchmarking"],
  asisten_ai: ["assistant-knowledge"],
  laporan_rektor: ["laporan-tahunan-rektor"],
});

// Halaman & Menu website: bawaan hanya admin utama, tetapi boleh diberikan ke admin khusus.
const SITE_PAGES = Object.freeze(["halaman-kustom", "menu-navigasi", "footer-website"]);

const ASSIGNABLE_PAGES = Object.freeze([...Object.values(PAGE_GROUPS).flat(), ...SITE_PAGES]);

const CUSTOM_ROLE = "admin_custom";

// Daftar halaman yang boleh dibuka sebuah akun. Nilai tak dikenal dibuang (fail closed).
const getAdminPages = (admin) => {
  const role = admin?.role;
  if (!isValidRole(role)) return [];
  if (ROLES[role].master) return [...ASSIGNABLE_PAGES];
  if (role === CUSTOM_ROLE) {
    const chosen = Array.isArray(admin.page_access) ? admin.page_access : [];
    return ASSIGNABLE_PAGES.filter((page) => chosen.includes(page));
  }
  return ROLES[role].modules.flatMap((moduleName) => PAGE_GROUPS[moduleName] ?? []);
};

const modulesForPages = (pages) =>
  Object.keys(PAGE_GROUPS).filter((moduleName) => PAGE_GROUPS[moduleName].some((page) => pages.includes(page)));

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

const getRoleLabel = (role) => (isValidRole(role) ? ROLES[role].label : "Tidak dikenal");

module.exports = {
  PAGE_GROUPS,
  SITE_PAGES,
  ASSIGNABLE_PAGES,
  CUSTOM_ROLE,
  getAdminPages,
  modulesForPages,
  MODULES,
  ALL_MODULES,
  ROLES,
  ROLE_KEYS,
  MASTER_ROLE,
  isValidRole,
  isMasterRole,
  getRoleModules,
  getRoleLabel,
  roleRank,
  canManageAccount,
};
