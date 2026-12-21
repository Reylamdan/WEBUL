const { z } = require("zod");
const { toPlainText } = require("../utils/sanitizeHtml");
const { SLUG_PATTERN } = require("../utils/slug");
const {
  CMS_SLUG_MAX_LENGTH,
  RESERVED_PAGE_SLUGS,
  STATIC_MENU_PARENT_IDS,
  PAGE_LIMITS,
  MENU_LIMITS,
} = require("../config/cms");
const {
  blocksSchema,
  pageTitleSchema,
  pageDescriptionSchema,
  isSafeLink,
} = require("../config/cmsBlocks");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ["draft", "published"];

// Field di luar skema ditolak, supaya klien tidak bisa menyisipkan data yang diatur server
// (id, status, published, createdBy, dll).
const strictBody = (shape) =>
  z.strictObject(shape, {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `Field tidak dikenal atau tidak boleh dikirim: ${issue.keys.join(", ")}`
        : undefined,
  });

const emptyToUndefined = (value) => (typeof value === "string" && value.trim() === "" ? undefined : value);

// ---------- Field ----------
const uuidField = (label) => z.string({ error: `${label} harus berupa teks` }).regex(UUID_PATTERN, `${label} tidak valid`);

const slugField = z
  .string({ error: "Slug harus berupa teks" })
  .trim()
  .toLowerCase()
  .min(1, "Slug tidak boleh kosong")
  .max(CMS_SLUG_MAX_LENGTH, `Slug maksimal ${CMS_SLUG_MAX_LENGTH} karakter`)
  .regex(SLUG_PATTERN, "Slug hanya boleh huruf kecil, angka, dan tanda hubung (contoh: sejarah-singkat)")
  .refine((slug) => !RESERVED_PAGE_SLUGS.includes(slug), "Slug ini dicadangkan sistem dan tidak boleh dipakai");

// Penanda versi data untuk kunci optimistik. Sengaja dibiarkan string (tidak diubah ke Date)
// agar presisi mikrodetik dari database tetap utuh saat dikirim balik.
const updatedAtField = z
  .string({ error: "updatedAt wajib dikirim (ambil dari data halaman terakhir)" })
  .trim()
  .min(10, "updatedAt tidak valid")
  .max(40, "updatedAt tidak valid")
  .refine((value) => !Number.isNaN(Date.parse(value)), "updatedAt tidak valid");

const noteField = z
  .union([z.null(), z.string({ error: "Catatan harus berupa teks" })])
  .transform((value) => (value === null ? "" : toPlainText(value)))
  .pipe(z.string().max(PAGE_LIMITS.NOTE_MAX, `Catatan maksimal ${PAGE_LIMITS.NOTE_MAX} karakter`));

// ---------- Params ----------
const pageIdParamsSchema = z.object({ id: uuidField("ID halaman") });

const pageVersionParamsSchema = z.object({
  id: uuidField("ID halaman"),
  versionNo: z.coerce
    .number({ error: "Nomor versi harus berupa angka" })
    .int("Nomor versi harus bilangan bulat")
    .min(1, "Nomor versi minimal 1")
    .max(1000000, "Nomor versi terlalu besar"),
});

const menuIdParamsSchema = z.object({ id: uuidField("ID menu") });

const publicPageSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(CMS_SLUG_MAX_LENGTH)
    .regex(SLUG_PATTERN, "Slug tidak valid"),
});

// ---------- Query ----------
const listPagesQuerySchema = z.object({
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "Halaman harus berupa angka" })
      .int("Halaman harus berupa bilangan bulat")
      .min(1, "Halaman minimal 1")
      .max(100000, "Halaman terlalu besar")
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "Limit harus berupa angka" })
      .int("Limit harus berupa bilangan bulat")
      .min(1, "Limit minimal 1")
      .max(50, "Maksimal 50 data per halaman")
      .default(10)
  ),
  status: z.preprocess(
    emptyToUndefined,
    z.enum(STATUSES, { error: "Status harus draft atau published" }).optional()
  ),
  search: z.preprocess(
    emptyToUndefined,
    z.string({ error: "Kata kunci harus berupa teks" }).trim().max(100, "Kata kunci maksimal 100 karakter").optional()
  ),
});

// ---------- Body: halaman ----------
const createPageSchema = strictBody({
  title: pageTitleSchema,
  slug: slugField.optional(),
  description: pageDescriptionSchema.optional(),
});

const updatePageSchema = strictBody({
  updatedAt: updatedAtField,
  title: pageTitleSchema.optional(),
  slug: slugField.optional(),
  description: pageDescriptionSchema.optional(),
  blocks: blocksSchema.optional(),
}).refine(
  (body) => ["title", "slug", "description", "blocks"].some((key) => body[key] !== undefined),
  "Minimal satu field (title, slug, description, blocks) harus dikirim"
);

const publishPageSchema = strictBody({
  updatedAt: updatedAtField,
  note: noteField.optional(),
});

const restorePageSchema = strictBody({
  updatedAt: updatedAtField,
  versionNo: z.coerce
    .number({ error: "Nomor versi harus berupa angka" })
    .int("Nomor versi harus bilangan bulat")
    .min(1, "Nomor versi minimal 1")
    .max(1000000, "Nomor versi terlalu besar"),
});

const emptyBodySchema = strictBody({});

// ---------- Body: menu ----------
const menuLabelField = z
  .string({ error: "Label menu wajib diisi" })
  .transform(toPlainText)
  .pipe(
    z
      .string()
      .min(1, "Label menu wajib diisi")
      .max(MENU_LIMITS.LABEL_MAX, `Label menu maksimal ${MENU_LIMITS.LABEL_MAX} karakter`)
  );

// Menu hanya boleh menaut ke path internal atau https:// (tanpa mailto/tel).
const menuHrefField = z
  .string({ error: "Tautan menu harus berupa teks" })
  .trim()
  .min(1, "Tautan menu tidak boleh kosong (kirim null bila tidak ada)")
  .max(MENU_LIMITS.HREF_MAX, `Tautan menu maksimal ${MENU_LIMITS.HREF_MAX} karakter`)
  .refine((value) => isSafeLink(value, { allowContact: false }), "Tautan menu harus berupa path internal (/halaman) atau https://");

const staticParentField = z.enum(STATIC_MENU_PARENT_IDS, {
  error: `Induk menu statis harus salah satu dari: ${STATIC_MENU_PARENT_IDS.join(", ")}`,
});

const menuTargetRules = (body, ctx) => {
  if (body.pageId && body.href) {
    ctx.addIssue({ code: "custom", path: ["href"], message: "Pilih salah satu: halaman (pageId) atau tautan (href), tidak boleh keduanya" });
  }
  if (body.parentId && body.staticParentId) {
    ctx.addIssue({ code: "custom", path: ["staticParentId"], message: "Pilih salah satu: induk menu dinamis (parentId) atau induk menu statis (staticParentId)" });
  }
};

// Posisi: taruh SEBELUM item saudara ini (null/tidak dikirim = paling akhir di induknya).
const beforeIdField = uuidField("ID item menu pembanding").nullable().optional();

const createMenuItemSchema = strictBody({
  beforeId: beforeIdField,
  label: menuLabelField,
  pageId: uuidField("ID halaman").nullable().optional(),
  href: menuHrefField.nullable().optional(),
  parentId: uuidField("ID induk menu").nullable().optional(),
  staticParentId: staticParentField.nullable().optional(),
  isVisible: z.boolean({ error: "isVisible harus true atau false" }).optional(),
  openNewTab: z.boolean({ error: "openNewTab harus true atau false" }).optional(),
}).superRefine(menuTargetRules);

const updateMenuItemSchema = strictBody({
  beforeId: beforeIdField,
  label: menuLabelField.optional(),
  pageId: uuidField("ID halaman").nullable().optional(),
  href: menuHrefField.nullable().optional(),
  parentId: uuidField("ID induk menu").nullable().optional(),
  staticParentId: staticParentField.nullable().optional(),
  isVisible: z.boolean({ error: "isVisible harus true atau false" }).optional(),
  openNewTab: z.boolean({ error: "openNewTab harus true atau false" }).optional(),
})
  .superRefine(menuTargetRules)
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    "Minimal satu field harus dikirim untuk memperbarui menu"
  );

// Pohon menu bawaan yang dikirim frontend untuk "Kelola seluruh navbar" / "Pulihkan menu bawaan".
// key = kunci tetap per item (jalur id dipisah titik, mis. "profil.sejarah").
const DEFAULT_KEY = /^[a-z0-9]+([.-][a-z0-9]+)*$/;
const defaultNodeSchema = z.lazy(() =>
  strictBody({
    key: z.string({ error: "key wajib diisi" }).max(120).regex(DEFAULT_KEY, "Format key tidak valid"),
    label: menuLabelField,
    href: menuHrefField.nullable().optional(),
    children: z.array(defaultNodeSchema).optional(),
  })
);

const syncDefaultMenuSchema = strictBody({
  items: z.array(defaultNodeSchema, { error: "items harus berupa daftar" }).min(1, "items tidak boleh kosong").max(MENU_LIMITS.MAX_ITEMS),
}).superRefine((body, ctx) => {
  const keys = new Set();
  let total = 0;
  const visit = (nodes, depth) => {
    for (const node of nodes) {
      total += 1;
      if (keys.has(node.key)) ctx.addIssue({ code: "custom", path: ["items"], message: `Key "${node.key}" dipakai lebih dari sekali` });
      keys.add(node.key);
      if (depth > MENU_LIMITS.MAX_DEPTH) ctx.addIssue({ code: "custom", path: ["items"], message: `Menu terlalu dalam (maksimal ${MENU_LIMITS.MAX_DEPTH} tingkat)` });
      if (node.children) visit(node.children, depth + 1);
    }
  };
  visit(body.items, 1);
  if (total > MENU_LIMITS.MAX_ITEMS) ctx.addIssue({ code: "custom", path: ["items"], message: `Jumlah item menu maksimal ${MENU_LIMITS.MAX_ITEMS}` });
});

const reorderMenuSchema = strictBody({
  items: z
    .array(
      strictBody({
        id: uuidField("ID menu"),
        parentId: uuidField("ID induk menu").nullable(),
        staticParentId: staticParentField.nullable(),
        sortOrder: z
          .number({ error: "sortOrder harus berupa angka" })
          .int("sortOrder harus bilangan bulat")
          .min(0, "sortOrder minimal 0")
          .max(100000, "sortOrder terlalu besar"),
      }).refine(
        (item) => !(item.parentId && item.staticParentId),
        "Pilih salah satu: parentId atau staticParentId"
      ),
      { error: "items harus berupa daftar" }
    )
    .min(1, "items minimal 1")
    .max(MENU_LIMITS.MAX_ITEMS, `items maksimal ${MENU_LIMITS.MAX_ITEMS}`)
    .superRefine((items, ctx) => {
      const seen = new Set();
      items.forEach((item, index) => {
        if (seen.has(item.id)) {
          ctx.addIssue({ code: "custom", path: [index, "id"], message: "ID menu muncul lebih dari sekali" });
        }
        seen.add(item.id);
      });
    }),
});

module.exports = {
  pageIdParamsSchema,
  pageVersionParamsSchema,
  menuIdParamsSchema,
  publicPageSlugParamsSchema,
  listPagesQuerySchema,
  createPageSchema,
  updatePageSchema,
  publishPageSchema,
  restorePageSchema,
  emptyBodySchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  reorderMenuSchema,
  syncDefaultMenuSchema,
};
