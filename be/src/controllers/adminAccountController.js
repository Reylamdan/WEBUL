const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { hashPassword, comparePassword } = require("../utils/password");
const { checkPasswordStrength, generateTemporaryPassword } = require("../utils/passwordPolicy");
const { clearSessionCookie } = require("../utils/cookies");
const { revokeAllForAdmin } = require("../services/adminSessionService");
const {
  CUSTOM_ROLE,
  getRoleLabel,
  getAdminPages,
  canManageAccount,
} = require("../config/adminRoles");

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
  pages: getAdminPages(row),
  isSelf: row.id === actor.id,
  // Hanya petunjuk tampilan. Penegak aturannya tetap pemeriksaan di setiap endpoint.
  canManagePassword: row.id !== actor.id && canManageAccount(actor.role, row.role),
  // Edit email/halaman, nonaktifkan, dan hapus memakai aturan yang sama.
  canManage: row.id !== actor.id && canManageAccount(actor.role, row.role),
});

// GET /api/admin/admin-accounts
const listAccounts = async (req, res) => {
  const { data, error } = await supabase
    .from("admins")
    .select("id, name, email, role, is_active, last_login_at, password_changed_at, page_access")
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
      req.method === "PATCH" || req.method === "DELETE"
        ? "Akun Anda sendiri tidak dapat diubah atau dihapus dari daftar ini"
        : "Gunakan fitur ubah password sendiri (wajib password lama) untuk akun Anda",
      403,
      "SELF_RESET_FORBIDDEN"
    );
  }

  const { data: target, error } = await supabase
    .from("admins")
    .select("id, name, email, role, is_active, last_login_at, password_changed_at, session_version, page_access")
    .eq("id", targetId)
    .maybeSingle();
  if (error) throwDbError("loadTarget", error);
  if (!target) throw new AppError("Akun admin tidak ditemukan", 404, "ADMIN_NOT_FOUND");

  if (!canManageAccount(req.admin.role, target.role)) {
    throw new AppError("Anda tidak berhak mengubah akun ini", 403, "FORBIDDEN_TARGET_ROLE");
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

const emailTaken = () => new AppError("Email sudah dipakai akun admin lain", 409, "EMAIL_TAKEN");

const assertEmailFree = async (email, exceptId) => {
  const { data, error } = await supabase.from("admins").select("id").eq("email", email).maybeSingle();
  if (error) throwDbError("assertEmailFree", error);
  if (data && data.id !== exceptId) throw emailTaken();
};

// POST /api/admin/admin-accounts  { name, email, pages, newPassword?, confirmPassword? }
const createAccount = async (req, res) => {
  const { name, email, pages, newPassword } = req.body;
  await assertEmailFree(email);

  const temporaryPassword = newPassword ? null : generateTemporaryPassword();
  const password = newPassword ?? temporaryPassword;
  if (newPassword) {
    const problems = checkPasswordStrength(newPassword, { email, name });
    if (problems.length) {
      throw new AppError("Data yang dikirim tidak valid", 400, "VALIDATION_ERROR",
        problems.map((message) => ({ field: "newPassword", message })));
    }
  }

  const { data, error } = await supabase
    .from("admins")
    .insert({
      name,
      email,
      password_hash: await hashPassword(password),
      role: CUSTOM_ROLE,
      page_access: pages,
      is_active: true,
      session_version: 0,
    })
    .select("id, name, email, role, is_active, last_login_at, password_changed_at, page_access")
    .single();
  if (error) {
    if (error.code === "23505") throw emailTaken();
    throwDbError("createAccount", error);
  }
  audit("admin_account_created", req.admin, data, temporaryPassword ? "temporary" : "manual");

  noStore(res);
  return res.status(201).json({
    success: true,
    message: "Admin baru berhasil ditambahkan",
    data: {
      account: publicAccount(data, req.admin),
      ...(temporaryPassword ? { temporaryPassword, shownOnce: true } : {}),
    },
  });
};

// PATCH /api/admin/admin-accounts/:id  { name?, email?, pages?, isActive? }
const updateAccount = async (req, res) => {
  const target = await loadTarget(req);
  const { name, email, pages, isActive } = req.body;
  const changes = {};

  if (name !== undefined && name !== target.name) changes.name = name;
  if (email !== undefined && email !== target.email) {
    await assertEmailFree(email, target.id);
    changes.email = email;
  }
  if (pages !== undefined) {
    const current = getAdminPages(target);
    // Role bawaan hanya berubah menjadi admin khusus bila pilihan halamannya memang berbeda.
    if (pages.length !== current.length || pages.some((page) => !current.includes(page))) {
      changes.role = CUSTOM_ROLE;
      changes.page_access = pages;
    }
  }
  if (isActive !== undefined && isActive !== target.is_active) changes.is_active = isActive;

  // Ganti email atau nonaktifkan = semua sesi akun itu dicabut. Perubahan halaman cukup dibaca ulang per request.
  const revoke = changes.email !== undefined || changes.is_active === false;
  if (revoke) changes.session_version = (target.session_version ?? 0) + 1;

  if (Object.keys(changes).length) {
    const { data, error } = await supabase
      .from("admins")
      .update(changes)
      .eq("id", target.id)
      .eq("session_version", target.session_version ?? 0)
      .select("id");
    if (error) {
      if (error.code === "23505") throw emailTaken();
      throwDbError("updateAccount", error);
    }
    if (!data || data.length !== 1) {
      throw new AppError("Akun baru saja diubah oleh proses lain, silakan coba lagi", 409, "CONCURRENT_UPDATE");
    }
    if (revoke) await revokeAllForAdmin(target.id, changes.is_active === false ? "account_disabled" : "email_changed");
    audit("admin_account_updated", req.admin, target, Object.keys(changes).join(","));
  }

  noStore(res);
  return res.json({
    success: true,
    message: "Akun admin berhasil diperbarui",
    data: { account: publicAccount({ ...target, ...changes }, req.admin), sessionsRevoked: revoke },
  });
};

// DELETE /api/admin/admin-accounts/:id
const deleteAccount = async (req, res) => {
  const target = await loadTarget(req);
  // Sesi ikut terhapus (ON DELETE CASCADE).
  const { error } = await supabase.from("admins").delete().eq("id", target.id);
  if (error) {
    if (error.code === "23503") {
      throw new AppError(
        "Akun ini masih terhubung dengan data lain sehingga tidak bisa dihapus. Nonaktifkan saja.",
        409,
        "ADMIN_HAS_DATA"
      );
    }
    throwDbError("deleteAccount", error);
  }
  audit("admin_account_deleted", req.admin, target, "hard");

  noStore(res);
  return res.json({ success: true, message: "Akun admin dihapus", data: { id: target.id } });
};

module.exports = {
  listAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  setPassword,
  createTemporaryPassword,
  changeOwnPassword,
};
