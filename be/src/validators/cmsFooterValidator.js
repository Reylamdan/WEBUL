const { z } = require("zod");
const { toPlainText } = require("../utils/sanitizeHtml");
const { isSafeLink } = require("../config/cmsBlocks");
const { FOOTER_LIMITS } = require("../config/cms");

// Konfigurasi footer. Semua teks dibersihkan menjadi teks polos; tautan hanya path internal, https://,
// mailto: atau tel:; ikon sosial hanya boleh menuju domain platformnya. Field di luar skema ditolak.

const unknownKeysMessage = (issue) =>
  issue.code === "unrecognized_keys"
    ? `Field tidak dikenal atau tidak boleh dikirim: ${issue.keys.join(", ")}`
    : undefined;

const strictObject = (shape) => z.strictObject(shape, { error: unknownKeysMessage });

const nullToEmpty = (value) => (value === null || value === undefined ? "" : value);

const text = (label, max, { required = false } = {}) =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: `${label} harus berupa teks` })
      .max(max * 3, `${label} maksimal ${max} karakter`)
      .transform(toPlainText)
      .pipe(
        required
          ? z.string().min(1, `${label} wajib diisi`).max(max, `${label} maksimal ${max} karakter`)
          : z.string().max(max, `${label} maksimal ${max} karakter`)
      )
  );

const link = (label) =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: `${label} harus berupa teks` })
      .trim()
      .min(1, `${label} wajib diisi`)
      .max(2000, `${label} terlalu panjang`)
      .refine(
        (value) => isSafeLink(value),
        `${label} harus berupa path internal (/halaman-lain), https://, mailto: atau tel:`
      )
  );

const arrayOf = (label, item, max) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? [] : value),
    z.array(item, { error: `${label} harus berupa daftar` }).max(max, `${label} maksimal ${max} item`)
  );

// ---- Media sosial ----
const SOCIAL_HOSTS = {
  instagram: ["instagram.com"],
  youtube: ["youtube.com", "youtu.be"],
  linkedin: ["linkedin.com"],
  facebook: ["facebook.com", "fb.com"],
  tiktok: ["tiktok.com"],
  x: ["x.com", "twitter.com"],
};
const SOCIAL_PLATFORMS = Object.keys(SOCIAL_HOSTS);

const hostMatches = (host, domain) => host === domain || host.endsWith(`.${domain}`);

const socialItem = strictObject({
  platform: z.enum(SOCIAL_PLATFORMS, { error: `Platform harus salah satu dari: ${SOCIAL_PLATFORMS.join(", ")}` }),
  url: z.preprocess(
    nullToEmpty,
    z.string({ error: "Tautan media sosial harus berupa teks" }).trim().min(1, "Tautan media sosial wajib diisi").max(500, "Tautan media sosial terlalu panjang")
  ),
}).superRefine((item, ctx) => {
  let parsed = null;
  try {
    parsed = new URL(item.url);
  } catch {
    parsed = null;
  }
  const host = parsed ? parsed.hostname.toLowerCase() : "";
  const valid =
    parsed &&
    parsed.protocol === "https:" &&
    !parsed.username &&
    !parsed.password &&
    SOCIAL_HOSTS[item.platform].some((domain) => hostMatches(host, domain));
  if (!valid) {
    ctx.addIssue({
      code: "custom",
      path: ["url"],
      message: `Tautan ${item.platform} harus berupa https:// menuju ${SOCIAL_HOSTS[item.platform].join(" / ")}`,
    });
  }
});

// ---- Tautan ----
const linkItem = strictObject({
  label: text("Teks tautan", FOOTER_LIMITS.LINK_LABEL_MAX, { required: true }),
  href: link("Tautan"),
  newTab: z.preprocess((value) => value ?? false, z.boolean({ error: "newTab harus true/false" })),
});

const column = strictObject({
  title: text("Judul kolom", FOOTER_LIMITS.TITLE_MAX, { required: true }),
  links: arrayOf("Daftar tautan kolom", linkItem, FOOTER_LIMITS.COLUMN_LINKS_MAX),
});

// ---- Kontak ----
const CONTACT_TYPES = ["text", "email", "phone", "whatsapp"];
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const PHONE = /^\+?[0-9 ()\-]{6,25}$/;

const contactLine = strictObject({
  type: z.enum(CONTACT_TYPES, { error: `Jenis kontak harus salah satu dari: ${CONTACT_TYPES.join(", ")}` }),
  label: text("Nama kontak", FOOTER_LIMITS.CONTACT_LABEL_MAX, { required: true }),
  value: text("Isi kontak", FOOTER_LIMITS.CONTACT_VALUE_MAX, { required: true }),
}).superRefine((line, ctx) => {
  const fail = (message) => ctx.addIssue({ code: "custom", path: ["value"], message });
  if (line.type === "email" && !EMAIL.test(line.value)) fail("Alamat email tidak valid");
  if ((line.type === "phone" || line.type === "whatsapp") && (!PHONE.test(line.value) || line.value.replace(/\D/g, "").length < 6)) {
    fail("Nomor telepon tidak valid (hanya angka, spasi, +, -, dan tanda kurung)");
  }
});

const footerConfigSchema = strictObject({
  about: strictObject({ text: text("Deskripsi universitas", FOOTER_LIMITS.ABOUT_MAX) }),
  social: arrayOf("Media sosial", socialItem, SOCIAL_PLATFORMS.length).superRefine((items, ctx) => {
    const seen = new Set();
    for (const item of items) {
      if (seen.has(item.platform)) {
        ctx.addIssue({ code: "custom", message: `Platform ${item.platform} dipakai lebih dari sekali` });
      }
      seen.add(item.platform);
    }
  }),
  columns: arrayOf("Kolom tautan", column, FOOTER_LIMITS.COLUMNS_MAX),
  contact: strictObject({
    title: text("Judul kontak", FOOTER_LIMITS.TITLE_MAX),
    lines: arrayOf("Daftar kontak", contactLine, FOOTER_LIMITS.CONTACT_LINES_MAX),
  }),
  bottom: strictObject({
    copyright: text("Teks hak cipta", FOOTER_LIMITS.COPYRIGHT_MAX),
    links: arrayOf("Tautan bagian bawah", linkItem, FOOTER_LIMITS.BOTTOM_LINKS_MAX),
  }),
});

const saveFooterSchema = strictObject({
  config: footerConfigSchema,
  // Waktu ubah terakhir yang dilihat admin. Wajib bila footer sudah pernah disimpan (cegah menimpa
  // perubahan admin lain).
  updatedAt: z.string({ error: "updatedAt harus berupa teks" }).min(1).max(64).nullable().optional(),
});

module.exports = { footerConfigSchema, saveFooterSchema, SOCIAL_PLATFORMS, CONTACT_TYPES };
