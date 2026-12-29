const { rateLimit } = require("express-rate-limit");

// Pembatas upload cover.
const coverUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak upload cover, coba lagi dalam 15 menit",
    code: "TOO_MANY_COVER_UPLOADS",
  },
});

// Pembatas upload dokumen akreditasi.
const documentUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak upload dokumen, coba lagi dalam 15 menit",
    code: "TOO_MANY_DOCUMENT_UPLOADS",
  },
});

// Pembatas upload file peraturan BAN-PT.
const regulationUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak upload dokumen, coba lagi dalam 15 menit",
    code: "TOO_MANY_DOCUMENT_UPLOADS",
  },
});

// Pembatas preview dan download dokumen.
const fileStreamLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 150,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak permintaan file, coba lagi beberapa saat lagi",
    code: "TOO_MANY_FILE_REQUESTS",
  },
});

// Gambar & video website (satu halaman bisa memuat banyak sekaligus).
const mediaStreamLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3000,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak permintaan media, coba lagi beberapa saat lagi",
    code: "TOO_MANY_FILE_REQUESTS",
  },
});

// Pembatas khusus login.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak percobaan login gagal, coba lagi dalam 15 menit",
    code: "TOO_MANY_LOGIN_ATTEMPTS",
  },
});

// Pembatas login per AKUN (email), terpisah dari per-IP. Berguna karena di balik proxy (mis. proxy Next.js)
// semua klien bisa tampak berasal dari satu IP bila TRUST_PROXY belum diatur. Dipasang SETELAH validate.
const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${String((req.body && req.body.email) || "")}`,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak percobaan login gagal, coba lagi dalam 15 menit",
    code: "TOO_MANY_LOGIN_ATTEMPTS",
  },
});

// Pembatas pengelolaan password oleh admin utama (per akun admin yang login).
const adminPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `pwadmin:${req.admin.id}`,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak permintaan pengelolaan password, coba lagi beberapa saat lagi",
    code: "TOO_MANY_PASSWORD_REQUESTS",
  },
});

// Pembatas tambah/ubah/hapus akun admin (per admin utama), terpisah dari kuota password.
const adminAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  keyGenerator: (req) => `acctadmin:${req.admin.id}`,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak perubahan akun, coba lagi beberapa saat lagi",
    code: "TOO_MANY_ACCOUNT_REQUESTS",
  },
});

// Ganti password sendiri: percobaan GAGAL (password lama salah) dibatasi agar sesi curian tidak bisa menebak.
const passwordFailureLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  // Hanya percobaan dengan password lama SALAH yang dihitung (ditandai controller lewat res.locals.passwordFailed).
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.locals.passwordFailed !== true,
  keyGenerator: (req) => `pwself:${req.admin.id}`,
  validate: { keyGeneratorIpFallback: false },
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak percobaan ubah password, coba lagi dalam 15 menit",
    code: "TOO_MANY_PASSWORD_ATTEMPTS",
  },
});

// Pembatas endpoint OAuth Google Drive.
// Limit dihitung bersama untuk connect + callback + disconnect dari satu IP (satu percobaan koneksi = 2 request).
// 10 terlalu ketat: admin yang mengulang koneksi saat menyiapkan OAuth cepat terkena 429.
const googleOAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak percobaan koneksi Google Drive, coba lagi dalam 15 menit",
    code: "TOO_MANY_GOOGLE_OAUTH_ATTEMPTS",
  },
});

// Pembatas upload video.
const videoUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Terlalu banyak upload video, coba lagi dalam 15 menit",
    code: "TOO_MANY_VIDEO_UPLOADS",
  },
});

// Pembatas perubahan data CMS (halaman, menu). Per admin; request baca (GET) tidak dihitung.
const cmsWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: (req) => req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS",
  keyGenerator: (req) => `cmswrite:${req.admin.id}`,
  validate: { keyGeneratorIpFallback: false },
  message: {
    success: false,
    message: "Terlalu banyak perubahan, coba lagi dalam beberapa menit",
    code: "TOO_MANY_CMS_WRITES",
  },
});

// Pembatas unggah gambar halaman CMS. Per admin.
const cmsMediaUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `cmsmedia:${req.admin.id}`,
  validate: { keyGeneratorIpFallback: false },
  message: {
    success: false,
    message: "Terlalu banyak unggah gambar, coba lagi dalam 15 menit",
    code: "TOO_MANY_CMS_UPLOADS",
  },
});

module.exports = {
  loginLimiter,
  loginAccountLimiter,
  adminPasswordLimiter,
  adminAccountLimiter,
  passwordFailureLimiter,
  coverUploadLimiter,
  documentUploadLimiter,
  regulationUploadLimiter,
  fileStreamLimiter,
  mediaStreamLimiter,
  googleOAuthLimiter,
  videoUploadLimiter,
  cmsWriteLimiter,
  cmsMediaUploadLimiter,
};