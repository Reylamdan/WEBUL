const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { hashPassword, comparePassword } = require("../utils/password");
const { checkPasswordStrength, generateTemporaryPassword } = require("../utils/passwordPolicy");
const { clearSessionCookie } = require("../utils/cookies");
const { revokeAllForAdmin } = require("../services/adminSessionService");
const { getRoleLabel, canManageAccount } = require("../config/adminRoles");

const noStore = (res) => res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });

const publicAccount = (row, actor) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  roleLabel: getRoleLabel(row.role),
  isActive: row.is_active,
  lastLoginAt: row.last_login_at ?? null,
  passwordChangedAt: row.password_changed_at ?? null,
  isSelf: row.id === actor.id,
  // Hanya petunjuk tampilan. Penegak aturannya tetap pemeriksaan di setiap endpoint.
  canManagePassword: row.id !== actor.id && canManageAccount(actor.role, row.role),
});

// GET /api/admin/admin-accounts
const listAccounts = async (req, res) => {
  const { data, error } = await supabase
    .from("admins")
    .select("id, name, email, role, is_active, last_login_at, password_changed_at")
    .order("name", { ascending: true });
  if (error) throwDbError("listAccounts", error);

  noStore(res);
  return res.json({ success: true, data: { accounts: data.map((row) => publicAccount(row, req.admin)) } });
};

const loadTarget = async (req) => {
  const targetId = req.params.id;

  if (targetId === req.admin.id) {
    // Tidak ada jalan pintas: mengganti password sendiri selalu lewat verifikasi password lama.
    throw new AppError(
      "Gunakan fitur ubah password sendiri (wajib password lama) untuk akun Anda",
      403,
      "SELF_RESET_FORBIDDEN"
    );
  }

  const { data: target, error } = await supabase
    .from("admins")
    .select("id, name, email, role, is_active, last_login_at, password_changed_at, session_version")
    .eq("id", targetId)
    .maybeSingle();
  if (error) throwDbError("loadTarget", error);
  if (!target) throw new AppError("Akun admin tidak ditemukan", 404, "ADMIN_NOT_FOUND");

  if (!canManageAccount(req.admin.role, target.role)) {
    throw new AppError("Anda tidak berhak mengubah password akun ini", 403, "FORBIDDEN_TARGET_ROLE");
  }
  return target;
};

// Mengganti hash + menaikkan session_version dalam SATU update bersyarat (CAS pada versi lama):
// sesi lama langsung tidak berlaku walaupun pencabutan baris sesi di bawah gagal.
const applyPasswordChange = async ({ target, newPassword, changedBy }) => {
  const passwordHash = await hashPassword(newPassword);
  const { data, error } = await supabase
    .from("admins")
    .update({
      password_hash: passwordHash,
      session_version: (target.session_version ?? 0) + 1,
      password_changed_at: new Date().toISOString(),
      password_changed_by: changedBy,
    })
    .eq("id", target.id)
    .eq("session_version", target.session_version ?? 0)
    .select("id");
  if (error) throwDbError("applyPasswordChange", error);
  if (!data || data.length !== 1) {
    throw new AppError("Akun baru saja diubah oleh proses lain, silakan coba lagi", 409, "CONCURRENT_UPDATE");
  }
  await revokeAllForAdmin(target.id, "password_changed");
};

const audit = (event, actor, target, mode) =>
  // Hanya ID dan jenis tindakan. Password tidak pernah masuk log.
  console.info(`[AUDIT] ${event} actor=${actor.id} target=${target.id} mode=${mode}`);

// PUT /api/admin/admin-accounts/:id/password  { newPassword, confirmPassword }
const setPassword = async (req, res) => {
  const target = await loadTarget(req);
  const problems = checkPasswordStrength(req.body.newPassword, { email: target.email, name: target.name });
  if (problems.length) {
    throw new AppError("Data yang dikirim tidak valid", 400, "VALIDATION_ERROR",
      problems.map((message) => ({ field: "newPassword", message })));
  }

  await applyPasswordChange({ target, newPassword: req.body.newPassword, changedBy: req.admin.id });
  audit("admin_password_set", req.admin, target, "manual");

  noStore(res);
  return res.json({
    success: true,
    message: "Password berhasil diubah. Seluruh sesi akun tersebut telah dicabut.",
    data: { account: publicAccount({ ...target, password_changed_at: new Date().toISOString() }, req.admin), sessionsRevoked: true },
  });
};

// POST /api/admin/admin-accounts/:id/temporary-password
// Password sementara ditampilkan SEKALI di response ini. Yang tersimpan hanya hash bcrypt.
const createTemporaryPassword = async (req, res) => {
  const target = await loadTarget(req);
  const temporaryPassword = generateTemporaryPassword();

  await applyPasswordChange({ target, newPassword: temporaryPassword, changedBy: req.admin.id });
  audit("admin_password_set", req.admin, target, "temporary");

  noStore(res);
  return res.json({
    success: true,
    message: "Password sementara dibuat. Salin sekarang: tidak dapat ditampilkan lagi.",
    data: {
      account: publicAccount({ ...target, password_changed_at: new Date().toISOString() }, req.admin),
      temporaryPassword,
      shownOnce: true,
      sessionsRevoked: true,
    },
  });
};

// PUT /api/admin/admin-accounts/me/password  { currentPassword, newPassword, confirmPassword }
const changeOwnPassword = async (req, res) => {
  const { data: me, error } = await supabase
    .from("admins")
    .select("id, name, email, password_hash, session_version")
    .eq("id", req.admin.id)
    .maybeSingle();
  if (error) throwDbError("changeOwnPassword: ambil admin", error);
  if (!me) throw new AppError("Akun tidak ditemukan", 404, "ADMIN_NOT_FOUND");

  const { currentPassword, newPassword } = req.body;

  if (!(await comparePassword(currentPassword, me.password_hash))) {
    res.locals.passwordFailed = true;
    throw new AppError("Password lama salah", 400, "INVALID_CURRENT_PASSWORD");
  }

  const problems = checkPasswordStrength(newPassword, { email: me.email, name: me.name });
  if (problems.length) {
    throw new AppError("Data yang dikirim tidak valid", 400, "VALIDATION_ERROR",
      problems.map((message) => ({ field: "newPassword", message })));
  }
  if (await comparePassword(newPassword, me.password_hash)) {
    throw new AppError("Password baru harus berbeda dari password lama", 400, "PASSWORD_UNCHANGED");
  }

  await applyPasswordChange({ target: me, newPassword, changedBy: me.id });
  audit("admin_password_changed_self", req.admin, me, "self");

  clearSessionCookie(res);
  noStore(res);
  return res.json({
    success: true,
    message: "Password berhasil diubah. Silakan login kembali dengan password baru.",
    data: { reauthRequired: true },
  });
};

module.exports = { listAccounts, setPassword, createTemporaryPassword, changeOwnPassword };
