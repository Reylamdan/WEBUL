// Definisi blok halaman CMS (v2) dan aturan keamanan kontennya.
//
// Bentuk data tiap blok SAMA dengan ComponentData milik editor Puck:
//   { type: "hero", props: { id: "hero-abc123", title: "...", ... } }
// sehingga `blocks` di database bisa langsung dipakai sebagai `content` Puck di tahap editor.
//
// Dua tingkat validasi:
//   1) SKEMA DRAFT (saat simpan): bentuk, panjang, sanitasi, tautan aman. Kolom boleh kosong
//      agar admin bisa menyimpan halaman yang belum selesai.
//   2) KELAYAKAN PUBLISH (findPublishProblems): kolom wajib terisi, pasangan kolom lengkap.
const { z } = require("zod");
const { sanitizeArticleHtml, toPlainText } = require("../utils/sanitizeHtml");
const { htmlToText } = require("../utils/excerpt");
const { getCoverPublicUrl } = require("../utils/coverStorage");
const { PAGE_LIMITS } = require("./cms");
const { parseYouTubeId, toCanonicalYouTubeUrl } = require("../utils/youtube");

// ---------------------------------------------------------------------
// Helper field
// ---------------------------------------------------------------------
const nullToEmpty = (value) => (value === null || value === undefined ? "" : value);

// Teks polos satu baris (judul, label, keterangan). Tag dibuang oleh toPlainText.
// Kolom yang tidak dikirim menjadi "" supaya bentuk data selalu konsisten.
const plainText = (label, max) =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: `${label} harus berupa teks` })
      .max(max * 5, `${label} maksimal ${max} karakter`)
      .transform(toPlainText)
      .pipe(z.string().max(max, `${label} maksimal ${max} karakter`))
  );

// ---- Tautan aman ----
// Diizinkan: path internal ("/profil"), https://, mailto:, tel:.
// Ditolak: javascript:, data:, http://, "//host" dan "/\host" (browser menganggapnya
// alamat eksternal), kredensial di URL (https://baik.com@jahat.com), spasi, karakter kontrol.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const INTERNAL_PATH = /^\/(?![/\\])[^\s\\]*$/;
const MAILTO = /^mailto:[^\s<>"'\\]{3,200}$/i;
const TEL = /^tel:\+?[0-9().-]{3,30}$/i;

const isHttpsUrl = (value) => {
  if (value.length > 2000 || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname.length > 0;
  } catch {
    return false;
  }
};

const isSafeLink = (value, { allowContact = true } = {}) => {
  if (typeof value !== "string" || value === "" || CONTROL_CHARS.test(value)) return false;
  if (INTERNAL_PATH.test(value)) return true;
  if (isHttpsUrl(value)) return true;
  return allowContact && (MAILTO.test(value) || TEL.test(value));
};

const linkField = (label) =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: `${label} harus berupa teks` })
      .trim()
      .max(2000, `${label} terlalu panjang`)
      .refine(
        (value) => value === "" || isSafeLink(value),
        `${label} harus berupa path internal (/halaman-lain), https://, mailto: atau tel:`
      )
  );

// Gambar hanya boleh berupa path hasil upload CMS (dibuat server): cms/<pageId>/<uuid>.<ext>.
// URL bebas ditolak, jadi admin tidak bisa menyisipkan gambar dari domain lain.
const UUID_PART = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const IMAGE_PATH = new RegExp(`^cms/${UUID_PART}/${UUID_PART}\\.(?:jpg|png|webp)$`);

const imagePathField = () =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: "Path gambar harus berupa teks" })
      .trim()
      .refine(
        (value) => value === "" || IMAGE_PATH.test(value),
        "Gambar harus berasal dari unggahan CMS (gunakan fitur unggah gambar)"
      )
  );

const richHtmlField = () =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: "Isi teks harus berupa teks" })
      .max(PAGE_LIMITS.RICH_TEXT_MAX * 2, `Isi teks maksimal ${PAGE_LIMITS.RICH_TEXT_MAX} karakter`)
      .transform(sanitizeArticleHtml)
      .pipe(
        z
          .string()
          .max(
            PAGE_LIMITS.RICH_TEXT_MAX,
            `Isi teks maksimal ${PAGE_LIMITS.RICH_TEXT_MAX} karakter setelah dibersihkan`
          )
      )
  );

// `imageUrl` hanya dekorasi di RESPONS (dibentuk server dari imagePath). Editor akan mengirimnya
// kembali saat menyimpan, jadi diterima lalu DIBUANG, tidak pernah disimpan, dan nilainya tidak
// pernah dipercaya (URL dari klien diabaikan sepenuhnya).
const ignoredField = () => z.unknown().optional();

const enumField = (label, values, fallback) =>
  z.preprocess(
    (value) => (value === null || value === undefined || value === "" ? fallback : value),
    z.enum(values, { error: `${label} harus salah satu dari: ${values.join(", ")}` })
  );

// Teks beberapa baris (paragraf, jawaban FAQ). Tag dibuang per baris dan baris kosong berlebih dirapikan,
// jadi hasilnya tetap teks polos; frontend menampilkannya sebagai teks (white-space: pre-line), bukan HTML.
const multilineText = (label, max) =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: `${label} harus berupa teks` })
      .max(max * 3, `${label} maksimal ${max} karakter`)
      .transform((value) =>
        value
          .replace(/\r\n?/g, "\n")
          .split("\n")
          .map(toPlainText)
          .join("\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      )
      .pipe(z.string().max(max, `${label} maksimal ${max} karakter`))
  );

// Tautan video: hanya YouTube. Disimpan dalam bentuk baku (https://www.youtube.com/watch?v=<id>),
// jadi frontend cukup mengambil ID-nya dan menanam lewat youtube-nocookie.com.
const youtubeUrlField = () =>
  z.preprocess(
    nullToEmpty,
    z
      .string({ error: "Tautan video harus berupa teks" })
      .trim()
      .refine(
        (value) => value === "" || parseYouTubeId(value) !== null,
        "Tautan video harus berupa tautan YouTube (https://www.youtube.com/watch?v=... atau https://youtu.be/...)"
      )
      .transform((value) => (value === "" ? "" : toCanonicalYouTubeUrl(parseYouTubeId(value))))
  );

const arrayField = (label, itemSchema, max) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? [] : value),
    z.array(itemSchema, { error: `${label} harus berupa daftar` }).max(max, `${label} maksimal ${max} item`)
  );

const blockIdField = z
  .string({ error: "ID blok wajib diisi" })
  .regex(/^[A-Za-z0-9_-]{1,80}$/, "ID blok hanya boleh huruf, angka, garis bawah, dan tanda hubung (maks 80)");

// ---------------------------------------------------------------------
// Daftar blok v2. Menambah blok baru = tambah satu entri di sini + satu komponen di FE.
//   fields      : skema tiap prop (tanpa id), TIDAK termasuk slot
//   slots       : nama prop berisi daftar blok anak (hanya komponen layout)
//   imageArrays : nama prop berupa daftar item yang punya `imagePath` (galeri)
//   required    : kolom yang wajib terisi saat PUBLISH
//   together    : pasangan kolom yang harus terisi bersamaan (atau kosong bersamaan)
//   check       : pemeriksaan tambahan saat PUBLISH -> [{ field, message }]
//   anySlot     : komponen layout harus punya minimal satu blok anak di salah satu slot
// ---------------------------------------------------------------------
const unknownKeysMessage = (issue) =>
  issue.code === "unrecognized_keys"
    ? `Field tidak dikenal atau tidak boleh dikirim: ${issue.keys.join(", ")}`
    : undefined;

const TONES = ["default", "primary", "muted"];
const ALIGNS = ["left", "center", "right"];

const imageItemSchema = () =>
  z
    .strictObject(
      { imagePath: imagePathField(), imageUrl: ignoredField(), alt: plainText("Teks alternatif gambar", 200) },
      { error: unknownKeysMessage }
    )
    .transform(({ imageUrl, ...rest }) => rest); // eslint-disable-line no-unused-vars

const faqItemSchema = () =>
  z.strictObject(
    { question: plainText("Pertanyaan", 200), answer: multilineText("Jawaban", 2000) },
    { error: unknownKeysMessage }
  );

// ---- Blok biasa (leaf): boleh di level atas maupun di dalam layout ----
const LEAF_BLOCKS = {
  richText: {
    label: "Teks",
    fields: { html: richHtmlField() },
    required: ["html"],
  },
  image: {
    label: "Gambar",
    fields: {
      imagePath: imagePathField(),
      imageUrl: ignoredField(),
      alt: plainText("Teks alternatif gambar", 200),
      caption: plainText("Keterangan gambar", 200),
      size: enumField("Ukuran gambar", ["full", "large", "medium", "small"], "full"),
      align: enumField("Perataan gambar", ALIGNS, "center"),
    },
    required: ["imagePath", "alt"],
  },
  button: {
    label: "Tombol",
    fields: {
      label: plainText("Label tombol", 60),
      href: linkField("Tautan tombol"),
      variant: enumField("Varian tombol", ["primary", "secondary"], "primary"),
      align: enumField("Perataan tombol", ALIGNS, "left"),
    },
    required: ["label", "href"],
  },
  heading: {
    label: "Judul",
    fields: {
      text: plainText("Teks judul", 200),
      level: enumField("Tingkat judul", ["h2", "h3", "h4"], "h2"),
      align: enumField("Perataan judul", ALIGNS, "left"),
      tone: enumField("Warna judul", TONES, "default"),
    },
    required: ["text"],
  },
  paragraph: {
    label: "Paragraf",
    fields: {
      text: multilineText("Teks paragraf", 3000),
      size: enumField("Ukuran teks", ["normal", "large"], "normal"),
      align: enumField("Perataan teks", ALIGNS, "left"),
      tone: enumField("Warna teks", TONES, "default"),
    },
    required: ["text"],
  },
  banner: {
    label: "Pengumuman singkat",
    fields: {
      tone: enumField("Jenis pengumuman", ["info", "success", "warning"], "info"),
      title: plainText("Judul pengumuman", 100),
      text: multilineText("Isi pengumuman", 400),
      linkLabel: plainText("Label tautan", 60),
      linkHref: linkField("Tautan"),
    },
    required: ["text"],
    together: [["linkLabel", "linkHref"]],
  },
  imageText: {
    label: "Gambar dengan deskripsi",
    fields: {
      imagePath: imagePathField(),
      imageUrl: ignoredField(),
      alt: plainText("Teks alternatif gambar", 200),
      title: plainText("Judul", 150),
      text: multilineText("Deskripsi", 1500),
      imageSide: enumField("Posisi gambar", ["left", "right"], "left"),
      buttonLabel: plainText("Label tombol", 60),
      buttonHref: linkField("Tautan tombol"),
    },
    required: ["imagePath", "alt", "title"],
    together: [["buttonLabel", "buttonHref"]],
  },
  infoCard: {
    label: "Kartu informasi",
    fields: {
      title: plainText("Judul kartu", 100),
      text: multilineText("Isi kartu", 600),
      tone: enumField("Gaya kartu", ["default", "soft", "primary"], "default"),
      linkLabel: plainText("Label tautan", 60),
      linkHref: linkField("Tautan"),
    },
    required: ["title"],
    together: [["linkLabel", "linkHref"]],
  },
  faq: {
    label: "FAQ",
    fields: {
      title: plainText("Judul FAQ", 150),
      items: arrayField("Daftar pertanyaan", faqItemSchema(), PAGE_LIMITS.FAQ_MAX_ITEMS),
    },
    required: [],
    check: (props) => {
      const problems = [];
      const items = props.items || [];
      if (items.length === 0) problems.push({ field: "items", message: "minimal satu pertanyaan wajib diisi" });
      items.forEach((item, i) => {
        if (!item.question || !item.answer) {
          problems.push({ field: "items", message: `pertanyaan nomor ${i + 1}: pertanyaan dan jawaban harus diisi keduanya` });
        }
      });
      return problems;
    },
  },
  gallery: {
    label: "Galeri gambar",
    fields: {
      columns: enumField("Jumlah kolom galeri", ["2", "3", "4"], "3"),
      items: arrayField("Daftar gambar", imageItemSchema(), PAGE_LIMITS.GALLERY_MAX_ITEMS),
    },
    imageArrays: ["items"],
    required: [],
    check: (props) => {
      const problems = [];
      const items = props.items || [];
      if (items.length === 0) problems.push({ field: "items", message: "minimal satu gambar wajib ditambahkan" });
      items.forEach((item, i) => {
        if (!item.imagePath) problems.push({ field: "items", message: `gambar nomor ${i + 1}: gambar belum dipilih` });
        else if (!item.alt) problems.push({ field: "items", message: `gambar nomor ${i + 1}: teks alternatif wajib diisi` });
      });
      return problems;
    },
  },
  video: {
    label: "Video YouTube",
    fields: {
      url: youtubeUrlField(),
      title: plainText("Judul video", 150),
      caption: plainText("Keterangan video", 200),
    },
    required: ["url", "title"],
  },
  spacer: {
    label: "Jarak kosong",
    fields: { size: enumField("Ukuran jarak", ["sm", "md", "lg", "xl"], "md") },
    required: [],
  },
};

const LEAF_TYPES = Object.keys(LEAF_BLOCKS);

// ---- Komponen layout: punya slot berisi blok lain ----
const makeBlockSchema = (type, fields) =>
  z.strictObject(
    {
      type: z.literal(type),
      props: z
        .strictObject({ id: blockIdField, ...fields }, { error: unknownKeysMessage })
        // buang imageUrl kiriman klien (lihat ignoredField); hanya imagePath yang disimpan
        .transform(({ imageUrl, ...rest }) => rest), // eslint-disable-line no-unused-vars
    },
    { error: unknownKeysMessage }
  );

const slotOf = (schemas) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? [] : value),
    z
      .array(
        z.discriminatedUnion("type", schemas, {
          error: "Blok ini tidak dikenal atau tidak boleh diletakkan di dalam komponen layout",
        }),
        { error: "Isi komponen layout harus berupa daftar blok" }
      )
      .max(PAGE_LIMITS.MAX_SLOT_BLOCKS, `Satu area maksimal ${PAGE_LIMITS.MAX_SLOT_BLOCKS} blok`)
  );

const leafSchemas = LEAF_TYPES.map((type) => makeBlockSchema(type, LEAF_BLOCKS[type].fields));

// Aturan penempatan (juga dicerminkan oleh `allow` di editor):
//   kolom   : hanya blok biasa
//   section : blok biasa + kolom (tanpa section di dalam section, tanpa hero)
//   atas    : semuanya
// Dengan begitu kedalaman maksimal 3 tingkat (section > kolom > blok).
const COLUMN_SLOT = slotOf(leafSchemas);

const COLUMN_GAP = enumField("Jarak antar kolom", ["sm", "md", "lg"], "md");

const LAYOUT_BLOCKS = {
  twoColumns: {
    label: "Dua kolom",
    fields: {
      ratio: enumField("Perbandingan lebar kolom", ["equal", "wide-left", "wide-right"], "equal"),
      gap: COLUMN_GAP,
      valign: enumField("Posisi vertikal isi kolom", ["top", "center"], "top"),
    },
    slotSchemas: { left: COLUMN_SLOT, right: COLUMN_SLOT },
    anySlot: true,
  },
  threeColumns: {
    label: "Tiga kolom",
    fields: {
      gap: COLUMN_GAP,
      valign: enumField("Posisi vertikal isi kolom", ["top", "center"], "top"),
    },
    slotSchemas: { col1: COLUMN_SLOT, col2: COLUMN_SLOT, col3: COLUMN_SLOT },
    anySlot: true,
  },
};

const columnSchemas = Object.entries(LAYOUT_BLOCKS).map(([type, def]) =>
  makeBlockSchema(type, { ...def.fields, ...def.slotSchemas })
);

const SECTION_SLOT = slotOf([...leafSchemas, ...columnSchemas]);

LAYOUT_BLOCKS.section = {
  label: "Section",
  fields: {
    background: enumField("Latar belakang section", ["white", "soft", "primary"], "white"),
    paddingY: enumField("Jarak atas-bawah section", ["none", "sm", "md", "lg"], "md"),
    width: enumField("Lebar isi section", ["narrow", "normal", "wide"], "normal"),
    align: enumField("Perataan teks section", ALIGNS, "left"),
  },
  slotSchemas: { content: SECTION_SLOT },
  anySlot: true,
};

const sectionSchema = makeBlockSchema("section", { ...LAYOUT_BLOCKS.section.fields, ...LAYOUT_BLOCKS.section.slotSchemas });

// ---- Hero: hanya di level atas ----
const HERO_BLOCK = {
  label: "Hero",
  fields: {
    title: plainText("Judul hero", 150),
    subtitle: plainText("Subjudul hero", 300),
    imagePath: imagePathField(),
    imageUrl: ignoredField(),
    buttonLabel: plainText("Label tombol", 60),
    buttonHref: linkField("Tautan tombol"),
  },
  required: ["title"],
  together: [["buttonLabel", "buttonHref"]],
};

// Registri tunggal semua blok. Dipakai validasi publish dan dekorasi respons.
const BLOCKS = {};
BLOCKS.hero = { ...HERO_BLOCK, slots: [] };
for (const [type, def] of Object.entries(LEAF_BLOCKS)) BLOCKS[type] = { ...def, slots: [] };
for (const [type, def] of Object.entries(LAYOUT_BLOCKS)) {
  BLOCKS[type] = { ...def, slots: Object.keys(def.slotSchemas) };
}

const heroSchema = makeBlockSchema("hero", HERO_BLOCK.fields);

const BLOCK_TYPES = Object.freeze(Object.keys(BLOCKS));

// Jenis blok yang boleh di setiap area (dipakai juga oleh editor lewat GET /api/admin/cms/blocks bila perlu).
const BLOCK_PLACEMENT = Object.freeze({
  top: BLOCK_TYPES,
  section: [...LEAF_TYPES, "twoColumns", "threeColumns"],
  column: LEAF_TYPES,
});

const blockSchema = z.discriminatedUnion(
  "type",
  [heroSchema, ...leafSchemas, ...columnSchemas, sectionSchema],
  { error: `Tipe blok tidak dikenal. Tipe yang tersedia: ${BLOCK_TYPES.join(", ")}` }
);

// Menelusuri pohon blok (urutan dokumen). `path` = indeks 0-based dari level atas ke blok itu.
const walkBlocks = (blocks, visit, path = []) => {
  (Array.isArray(blocks) ? blocks : []).forEach((block, index) => {
    const here = [...path, index];
    visit(block, here);
    const def = block && BLOCKS[block.type];
    if (def) for (const slot of def.slots) walkBlocks(block.props && block.props[slot], visit, here);
  });
};

// ---------------------------------------------------------------------
// Skema konten halaman: { title, description, blocks }
// ---------------------------------------------------------------------
const pageTitleSchema = z
  .string({ error: "Judul halaman wajib diisi" })
  .transform(toPlainText)
  .pipe(
    z
      .string()
      .min(PAGE_LIMITS.TITLE_MIN, `Judul halaman minimal ${PAGE_LIMITS.TITLE_MIN} karakter`)
      .max(PAGE_LIMITS.TITLE_MAX, `Judul halaman maksimal ${PAGE_LIMITS.TITLE_MAX} karakter`)
  );

// null/"" -> "" (deskripsi SEO boleh kosong)
const pageDescriptionSchema = z
  .union([z.null(), z.string({ error: "Deskripsi harus berupa teks" })])
  .transform((value) => (value === null ? "" : toPlainText(value)))
  .pipe(
    z.string().max(PAGE_LIMITS.DESCRIPTION_MAX, `Deskripsi maksimal ${PAGE_LIMITS.DESCRIPTION_MAX} karakter`)
  );

const blocksSchema = z
  .array(blockSchema, { error: "Blok halaman harus berupa daftar" })
  .max(PAGE_LIMITS.MAX_BLOCKS, `Satu halaman maksimal ${PAGE_LIMITS.MAX_BLOCKS} blok`)
  .superRefine((blocks, ctx) => {
    // ID harus unik di SELURUH pohon (termasuk blok di dalam layout), dan total blok dibatasi.
    const seen = new Set();
    let total = 0;
    walkBlocks(blocks, (block, path) => {
      total += 1;
      const id = block.props.id;
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: [path[0], "props", "id"],
          message: `ID blok "${id}" dipakai lebih dari sekali`,
        });
      }
      seen.add(id);
    });
    if (total > PAGE_LIMITS.MAX_TOTAL_BLOCKS) {
      ctx.addIssue({
        code: "custom",
        message: `Satu halaman maksimal ${PAGE_LIMITS.MAX_TOTAL_BLOCKS} blok termasuk yang ada di dalam layout`,
      });
    }
  });

const pageContentSchema = z.strictObject(
  { title: pageTitleSchema, description: pageDescriptionSchema, blocks: blocksSchema },
  { error: unknownKeysMessage }
);

// ---------------------------------------------------------------------
// Kelayakan publish. Mengembalikan daftar masalah (kosong = layak).
// `blockIndex` = indeks blok level atas; `path` = nomor bertingkat untuk pesan ("2.1.3").
// ---------------------------------------------------------------------
const isEmptyField = (field, value) =>
  field === "html" ? htmlToText(String(value ?? "")).length === 0 : !String(value ?? "").trim();

const findPublishProblems = (content) => {
  const problems = [];
  if (!content || !Array.isArray(content.blocks) || content.blocks.length === 0) {
    problems.push({ blockIndex: null, blockId: null, type: null, field: "blocks", message: "Halaman harus punya minimal satu blok sebelum dipublikasikan" });
    return problems;
  }

  walkBlocks(content.blocks, (block, path) => {
    const def = BLOCKS[block.type];
    const number = path.map((n) => n + 1).join(".");
    if (!def) {
      problems.push({ blockIndex: path[0], blockId: block.props && block.props.id, type: block.type, field: "type", message: "Tipe blok tidak dikenal" });
      return;
    }
    const base = { blockIndex: path[0], blockId: block.props.id, type: block.type };
    const prefix = `Blok ${def.label} nomor ${number}`;

    for (const field of def.required || []) {
      if (isEmptyField(field, block.props[field])) {
        problems.push({ ...base, field, message: `${prefix}: kolom "${field}" wajib diisi` });
      }
    }
    for (const [a, b] of def.together || []) {
      const emptyA = isEmptyField(a, block.props[a]);
      const emptyB = isEmptyField(b, block.props[b]);
      if (emptyA !== emptyB) {
        const missing = emptyA ? a : b;
        problems.push({ ...base, field: missing, message: `${prefix}: "${a}" dan "${b}" harus diisi bersamaan` });
      }
    }
    if (def.check) {
      for (const problem of def.check(block.props)) {
        problems.push({ ...base, field: problem.field, message: `${prefix}: ${problem.message}` });
      }
    }
    if (def.anySlot) {
      const hasChild = def.slots.some((slot) => Array.isArray(block.props[slot]) && block.props[slot].length > 0);
      if (!hasChild) problems.push({ ...base, field: def.slots[0], message: `${prefix}: belum berisi komponen apa pun` });
    }
  });

  return problems;
};

// ---------------------------------------------------------------------
// Dekorasi untuk respons: blok bergambar mendapat `imageUrl` yang dibentuk SERVER dari path
// (termasuk item galeri dan blok di dalam layout). Path asli tetap ikut supaya editor bisa menyimpannya.
// ---------------------------------------------------------------------
const urlOrNull = (imagePath) => (imagePath ? getCoverPublicUrl(imagePath) : null);

const decorateBlock = (block) => {
  const def = BLOCKS[block.type];
  if (!def) return block;
  const props = { ...block.props };
  if (def.fields && Object.prototype.hasOwnProperty.call(def.fields, "imagePath")) {
    props.imageUrl = urlOrNull(props.imagePath);
  }
  for (const name of def.imageArrays || []) {
    props[name] = (Array.isArray(props[name]) ? props[name] : []).map((item) => ({ ...item, imageUrl: urlOrNull(item.imagePath) }));
  }
  for (const slot of def.slots) props[slot] = decorateBlocks(props[slot]);
  return { ...block, props };
};

const decorateBlocks = (blocks) => (Array.isArray(blocks) ? blocks : []).map(decorateBlock);

module.exports = {
  BLOCKS,
  BLOCK_TYPES,
  BLOCK_PLACEMENT,
  blockSchema,
  blocksSchema,
  pageTitleSchema,
  pageDescriptionSchema,
  pageContentSchema,
  findPublishProblems,
  decorateBlocks,
  isSafeLink,
  IMAGE_PATH,
};
