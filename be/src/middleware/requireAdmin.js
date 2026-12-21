const supabase = require("../config/supabase");
const env = require("../config/env");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { verifyAdminToken } = require("../utils/token");
const { getSessionToken, clearSessionCookie } = require("../utils/cookies");
const { csrfTokenFor, safeEqual, getSessionById } = require("../services/adminSessionService");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const originOf = (value) => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

// Perlindungan CSRF untuk request yang mengubah data (autentikasi memakai cookie):
//  1. Origin (atau Referer) bila ada HARUS salah satu origin di FRONTEND_URL.
//  2. Header X-CSRF-Token wajib dan harus cocok dengan token sesi ini.
const assertCsrf = (req, sessionId) => {
  if (SAFE_METHODS.has(req.method)) return;

  const origin = req.headers.origin;
  if (origin !== undefined) {
    if (!env.frontendOrigins.includes(origin)) {
      throw new AppError("Permintaan ditolak (origin tidak diizinkan)", 403, "CSRF_ORIGIN_REJECTED");
    }
  } else if (req.headers.referer && !env.frontendOrigins.includes(originOf(req.headers.referer))) {
    throw new AppError("Permintaan ditolak (origin tidak diizinkan)", 403, "CSRF_ORIGIN_REJECTED");
  }

  const supplied = req.headers["x-csrf-token"];
  if (typeof supplied !== "string" || !supplied || !safeEqual(supplied, csrfTokenFor(sessionId))) {
    throw new AppError("Token CSRF tidak valid", 403, "CSRF_TOKEN_INVALID");
  }
};

const reject = (res, message, status, code) => {
  clearSessionCookie(res); // cookie yang sudah tidak berlaku tidak perlu disimpan browser
  return new AppError(message, status, code);
};

// Autentikasi + otorisasi admin berbasis cookie HttpOnly:
// 1. Cookie sesi harus ada dan JWT-nya valid (HS256, issuer, belum kedaluwarsa, memuat sid).
// 2. Baris sesi di database harus ada, milik admin tersebut, belum dicabut, belum kedaluwarsa,
//    dan versinya sama dengan session_version admin (naik setiap password diganti).
// 3. Admin harus MASIH ADA dan AKTIF di database.
// 4. Request yang mengubah data wajib lolos pemeriksaan CSRF.
// Header Authorization TIDAK lagi dipakai. Role selalu dari database.
const requireAdmin = async (req, res, next) => {
  const raw = getSessionToken(req);
  if (!raw) {
    throw new AppError("Token autentikasi tidak ditemukan", 401, "UNAUTHORIZED");
  }

  let payload;
  try {
    payload = verifyAdminToken(raw);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw reject(res, "Sesi telah berakhir, silakan login kembali", 401, "TOKEN_EXPIRED");
    }
    throw reject(res, "Token tidak valid", 401, "INVALID_TOKEN");
  }

  if (payload.role !== "admin") {
    throw new AppError("Akses ditolak", 403, "FORBIDDEN");
  }

  if (
    typeof payload.sub !== "string" || !UUID_PATTERN.test(payload.sub) ||
    typeof payload.sid !== "string" || !UUID_PATTERN.test(payload.sid)
  ) {
    throw reject(res, "Token tidak valid", 401, "INVALID_TOKEN");
  }

  const session = await getSessionById(payload.sid);
  if (
    !session ||
    session.admin_id !== payload.sub ||
    session.revoked_at ||
    Date.parse(session.expires_at) <= Date.now()
  ) {
    throw reject(res, "Sesi tidak berlaku, silakan login kembali", 401, "SESSION_REVOKED");
  }

  const { data: admin, error } = await supabase
    .from("admins")
    .select("id, name, email, role, is_active, last_login_at, created_at, session_version")
    .eq("id", payload.sub)
    .maybeSingle();

  if (error) throwDbError("requireAdmin: ambil admin", error);

  if (!admin || !admin.is_active) {
    throw reject(res, "Akun tidak ditemukan atau tidak aktif", 401, "UNAUTHORIZED");
  }

  if ((admin.session_version ?? 0) !== session.admin_version) {
    throw reject(res, "Sesi tidak berlaku, silakan login kembali", 401, "SESSION_REVOKED");
  }

  assertCsrf(req, session.id);

  // Hanya field yang aman. password_hash tidak pernah diambil di sini.
  req.admin = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role,
    lastLoginAt: admin.last_login_at,
    createdAt: admin.created_at,
  };
  req.session = { id: session.id, csrfToken: csrfTokenFor(session.id) };

  return next();
};

module.exports = requireAdmin;
