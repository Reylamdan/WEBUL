const { z } = require("zod");
const { ROLE_KEYS, CUSTOM_ROLE, ASSIGNABLE_PAGES } = require("../config/adminRoles");
const { MAX_PASSWORD_BYTES, isWithinBcryptLimit } = require("../utils/password");
const { checkPasswordStrength } = require("../utils/passwordPolicy");

// Email selalu disimpan dan dicari dalam huruf kecil.
const emailField = z
  .string({ error: "Email wajib diisi" })
  .trim()
  .toLowerCase()
  .min(1, "Email wajib diisi")
  .max(254, "Email terlalu panjang")
  .pipe(z.email({ error: "Format email tidak valid" }));

// Untuk LOGIN: tidak menerapkan aturan kekuatan password, hanya memastikan ada isinya.
const loginSchema = z.object({
  email: emailField,
  password: z
    .string({ error: "Password wajib diisi" })
    .min(1, "Password wajib diisi")
    .refine(isWithinBcryptLimit, `Password maksimal ${MAX_PASSWORD_BYTES} byte`),
});

// admin_custom dibuat lewat panel (butuh daftar halaman), bukan lewat script seed.
const SEED_ROLE_KEYS = ROLE_KEYS.filter((key) => key !== CUSTOM_ROLE);

// Untuk MEMBUAT admin (dipakai script seed): aturan kekuatan password diterapkan di sini.
const createAdminSchema = z.object({
  name: z
    .string({ error: "Nama wajib diisi" })
    .trim()
    .min(2, "Nama minimal 2 karakter")
    .max(100, "Nama maksimal 100 karakter"),
  email: emailField,
  password: z
    .string({ error: "Password wajib diisi" })
    .superRefine((value, ctx) => {
      for (const message of checkPasswordStrength(value)) ctx.addIssue({ code: "custom", message });
    }),
  role: z.enum(SEED_ROLE_KEYS, { error: `Role harus salah satu dari: ${SEED_ROLE_KEYS.join(", ")}` }),
});

const uuidParam = z.object({
  id: z.uuid({ error: "ID akun tidak valid" }),
});

// Kebijakan kekuatan password dasar (konteks email akun dicek lagi di controller).
const newPasswordField = z
  .string({ error: "Password baru wajib diisi" })
  .superRefine((value, ctx) => {
    for (const message of checkPasswordStrength(value)) ctx.addIssue({ code: "custom", message });
  });

const confirmMatches = (data, ctx) => {
  if (data.newPassword !== data.confirmPassword) {
    ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "Konfirmasi password tidak sama" });
  }
};

const setPasswordSchema = z
  .object({
    newPassword: newPasswordField,
    confirmPassword: z.string({ error: "Konfirmasi password wajib diisi" }),
  })
  .strict()
  .superRefine(confirmMatches);

const changeOwnPasswordSchema = z
  .object({
    currentPassword: z
      .string({ error: "Password lama wajib diisi" })
      .min(1, "Password lama wajib diisi")
      .refine(isWithinBcryptLimit, `Password maksimal ${MAX_PASSWORD_BYTES} byte`),
    newPassword: newPasswordField,
    confirmPassword: z.string({ error: "Konfirmasi password wajib diisi" }),
  })
  .strict()
  .superRefine(confirmMatches);

// Body kosong untuk pembuatan password sementara (tidak menerima field apa pun).
const emptyBodySchema = z.object({}).strict();

const nameField = createAdminSchema.shape.name;

const pagesField = z
  .array(z.enum(ASSIGNABLE_PAGES, { error: "Halaman tidak dikenal" }), { error: "Pilih halaman untuk admin ini" })
  .min(1, "Pilih minimal satu halaman")
  .transform((pages) => [...new Set(pages)]);

// Tambah admin dari panel. Tanpa newPassword = sistem membuat password sementara.
const createAccountSchema = z
  .object({
    name: nameField,
    email: emailField,
    pages: pagesField,
    newPassword: newPasswordField.optional(),
    confirmPassword: z.string().optional(),
  })
  .strict()
  .superRefine(confirmMatches);

const updateAccountSchema = z
  .object({
    name: nameField.optional(),
    email: emailField.optional(),
    pages: pagesField.optional(),
    isActive: z.boolean({ error: "Status akun tidak valid" }).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, "Tidak ada data yang diubah");

module.exports = {
  SEED_ROLE_KEYS,
  createAccountSchema,
  updateAccountSchema,
  loginSchema,
  createAdminSchema,
  uuidParam,
  setPasswordSchema,
  changeOwnPasswordSchema,
  emptyBodySchema,
};