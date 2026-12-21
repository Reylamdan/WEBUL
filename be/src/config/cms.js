// Konstanta fitur CMS: halaman kustom buatan admin utama + menu dinamis.
// Satu sumber kebenaran untuk validator, service, dan tes. Batas yang ditulis di sini
// HARUS selaras dengan constraint di supabase/migrations/20261212_cms_pages_and_menu.sql.

// Slug halaman. Format sama dengan slug berita (lihat utils/slug.js), batas lebih pendek.
const CMS_SLUG_MAX_LENGTH = 100;
const CMS_SLUG_FALLBACK = "halaman";

// Halaman publik hidup di /halaman/[slug], jadi bentrok dengan route statis tidak mungkin.
// Daftar ini tetap dicadangkan agar aman jika suatu hari prefix diubah.
const RESERVED_PAGE_SLUGS = Object.freeze(["admin", "api", "halaman", "login"]);

const PUBLIC_PAGE_PATH_PREFIX = "/halaman";

// Id menu statis di frontend (components/site-shell.tsx: globalNavigation) yang boleh
// dijadikan induk dropdown bagi menu dinamis. Ubah daftar ini bila menu statis berubah.
const STATIC_MENU_PARENT_IDS = Object.freeze([
  "profil",
  "akademik",
  "pmb",
  "lppm",
  "kehidupan",
  "alumni",
  "lpm",
  "laporan",
]);

const PAGE_LIMITS = Object.freeze({
  TITLE_MIN: 2,
  TITLE_MAX: 200,
  DESCRIPTION_MAX: 300,
  MAX_BLOCKS: 100,
  // Batas blok di dalam satu slot layout (Section / kolom) dan total seluruh blok (termasuk yang bersarang).
  MAX_SLOT_BLOCKS: 50,
  MAX_TOTAL_BLOCKS: 300,
  FAQ_MAX_ITEMS: 30,
  GALLERY_MAX_ITEMS: 24,
  // Ukuran JSON (byte) satu konten halaman. Constraint database (700000) sengaja lebih longgar
  // sebagai pengaman terakhir, karena jsonb::text menambah spasi.
  MAX_CONTENT_BYTES: 500000,
  RICH_TEXT_MAX: 50000,
  NOTE_MAX: 200,
});

const MENU_LIMITS = Object.freeze({
  LABEL_MAX: 80,
  HREF_MAX: 500,
  // Menu bawaan website sudah 4 tingkat dan ~75 item, jadi batasnya dilonggarkan agar admin masih
  // punya ruang menambah halaman sendiri.
  MAX_ITEMS: 500,
  MAX_DEPTH: 6,
});

// Jumlah riwayat versi (hasil publish) yang disimpan per halaman. Yang lebih lama dihapus.
const VERSION_RETENTION = 30;

// Batas isi footer (be/src/validators/cmsFooterValidator.js). Dicerminkan di frontend.
const FOOTER_LIMITS = Object.freeze({
  ABOUT_MAX: 400,
  TITLE_MAX: 60,
  LINK_LABEL_MAX: 80,
  COLUMNS_MAX: 4,
  COLUMN_LINKS_MAX: 12,
  CONTACT_LABEL_MAX: 40,
  CONTACT_VALUE_MAX: 200,
  CONTACT_LINES_MAX: 8,
  COPYRIGHT_MAX: 200,
  BOTTOM_LINKS_MAX: 6,
});

module.exports = {
  FOOTER_LIMITS,
  CMS_SLUG_MAX_LENGTH,
  CMS_SLUG_FALLBACK,
  RESERVED_PAGE_SLUGS,
  PUBLIC_PAGE_PATH_PREFIX,
  STATIC_MENU_PARENT_IDS,
  PAGE_LIMITS,
  MENU_LIMITS,
  VERSION_RETENTION,
};
