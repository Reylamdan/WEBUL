const crypto = require("crypto");
const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { hashPassword, comparePassword } = require("../utils/password");
const { setSessionCookie, clearSessionCookie } = require("../utils/cookies");
const { createSession, revokeSession } = require("../services/adminSessionService");
const { getRoleModules, getRoleLabel } = require("../config/adminRoles");

// Bentuk data admin untuk FE: role + modul yang boleh diakses (dipakai FE untuk menyaring menu sidebar).
// Penyaringan di FE hanya kenyamanan tampilan; penegak aksesnya tetap middleware di backend.
const accessInfo = (role) => ({
  role,
  roleLabel: getRoleLabel(role),
  modules: getRoleModules(role),
});

// Hash palsu untuk menyamakan waktu respons ketika email tidak terdaftar,
// supaya penyerang tidak bisa menebak email mana yang valid dari kecepatan respons.
const dummyHashPromise = hashPassword(crypto.randomBytes(16).toString("hex"));

const noStore = (res) => res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });

// POST /api/auth/login  (body sudah divalidasi dan dinormalisasi oleh middleware validate)
// JWT TIDAK dikirim di body: hanya lewat cookie HttpOnly.
const login = async (req, res) => {
  const { email, password } = req.body;

  const { data: admin, error } = await supabase
    .from("admins")
    .select("id, name, email, role, password_hash, is_active, session_version")
    .eq("email", email)
    .maybeSingle();

  if (error) throwDbError("login: ambil admin", error);

  // Selalu jalankan perbandingan bcrypt, bahkan jika email tidak ditemukan
  const hashToCompare = admin ? admin.password_hash : await dummyHashPromise;
  const passwordMatches = await comparePassword(password, hashToCompare);

  // Pesan sengaja sama untuk email salah, password salah, dan akun nonaktif
  if (!admin || !passwordMatches || !admin.is_active) {
    throw new AppError("Email atau password salah", 401, "INVALID_CREDENTIALS");
  }

  // Mencatat waktu login terakhir. Jika gagal, login tetap berhasil.
  const { error: updateError } = await supabase
    .from("admins")
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", admin.id);

  if (updateError) {
    console.error(`[DB] login: gagal memperbarui last_login_at: ${updateError.message}`);
  }

  const session = await createSession(admin, req.headers["user-agent"]);
  setSessionCookie(res, session.token);
  noStore(res);

  return res.json({
    success: true,
    message: "Login berhasil",
    data: {
      expiresAt: session.expiresAt,
      csrfToken: session.csrfToken,
      admin: { id: admin.id, name: admin.name, email: admin.email, ...accessInfo(admin.role) },
    },
  });
};

// GET /api/auth/me  (req.admin diisi oleh middleware requireAdmin)
const me = async (req, res) => {
  noStore(res);
  return res.json({
    success: true,
    data: { csrfToken: req.session.csrfToken, admin: { ...req.admin, ...accessInfo(req.admin.role) } },
  });
};

// POST /api/auth/logout  (requireAdmin + CSRF): mencabut sesi di server lalu menghapus cookie.
const logout = async (req, res) => {
  await revokeSession(req.session.id, "logout");
  clearSessionCookie(res);
  noStore(res);
  return res.json({ success: true, message: "Anda telah keluar", data: {} });
};

module.exports = { login, me, logout, accessInfo };
