// Logika bisnis halaman CMS buatan admin utama.
//
// Model: tiap halaman punya DRAFT (yang diedit admin) dan PUBLISHED (yang dilihat pengunjung).
// Publish menyalin draft ke published + menyimpan riwayat versi. Penyimpanan memakai kunci
// optimistik (updated_at) supaya dua admin utama tidak saling menimpa tanpa sadar.
//
// Catatan konsistensi: Supabase JS tidak punya transaksi multi-langkah. Langkah yang penting
// (mengubah halaman) memakai compare-and-set pada updated_at; riwayat versi ditulis SETELAH
// halaman berhasil diubah, sehingga kegagalan riwayat tidak pernah membuat isi live salah.
const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { slugify } = require("../utils/slug");
const { escapeLikeTerm } = require("../utils/searchTerm");
const {
  CMS_SLUG_MAX_LENGTH,
  CMS_SLUG_FALLBACK,
  RESERVED_PAGE_SLUGS,
  PUBLIC_PAGE_PATH_PREFIX,
  PAGE_LIMITS,
  VERSION_RETENTION,
} = require("../config/cms");
const { pageContentSchema, findPublishProblems, decorateBlocks } = require("../config/cmsBlocks");

const UNIQUE_VIOLATION = "23505";
const RANGE_NOT_SATISFIABLE = "PGRST103";

const SUMMARY_COLUMNS =
  "id, slug, status, title, draft_updated_at, published_at, created_at, updated_at";
const FULL_COLUMNS = `${SUMMARY_COLUMNS}, draft, published`;

const pageNotFound = () => new AppError("Halaman tidak ditemukan", 404, "PAGE_NOT_FOUND");
const versionNotFound = () => new AppError("Versi halaman tidak ditemukan", 404, "PAGE_VERSION_NOT_FOUND");
const pageConflict = () =>
  new AppError(
    "Halaman sudah diubah di tempat lain. Muat ulang halaman lalu coba lagi",
    409,
    "PAGE_CONFLICT"
  );
const slugTaken = () => new AppError("Slug sudah dipakai halaman lain", 409, "SLUG_TAKEN");

// ---------------------------------------------------------------------
// Serializer (camelCase)
// ---------------------------------------------------------------------
const toTime = (value) => (value ? Date.parse(value) : NaN);

const hasUnpublishedChanges = (row) => {
  const draftAt = toTime(row.draft_updated_at);
  const publishedAt = toTime(row.published_at);
  if (Number.isNaN(draftAt) || Number.isNaN(publishedAt)) return false;
  return draftAt > publishedAt;
};

const serializeContent = (content) => ({
  title: content.title,
  description: content.description ?? "",
  blocks: decorateBlocks(content.blocks),
});

const serializePageSummary = (row) => ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  status: row.status,
  isPublished: row.status === "published",
  hasUnpublishedChanges: hasUnpublishedChanges(row),
  publicPath: `${PUBLIC_PAGE_PATH_PREFIX}/${row.slug}`,
  publishedAt: row.published_at ?? null,
  draftUpdatedAt: row.draft_updated_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const serializePage = (row) => ({
  ...serializePageSummary(row),
  draft: serializeContent(row.draft),
  published: row.published ? serializeContent(row.published) : null,
});

const serializePublicPage = (row) => ({
  slug: row.slug,
  title: row.published.title,
  description: row.published.description ?? "",
  blocks: decorateBlocks(row.published.blocks),
  publishedAt: row.published_at,
});

const serializeVersionSummary = (row) => ({
  versionNo: row.version_no,
  note: row.note ?? "",
  createdAt: row.created_at,
});

// ---------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------
const assertContentSize = (content) => {
  const bytes = Buffer.byteLength(JSON.stringify(content), "utf8");
  if (bytes > PAGE_LIMITS.MAX_CONTENT_BYTES) {
    throw new AppError(
      `Konten halaman terlalu besar (maksimal ${Math.round(PAGE_LIMITS.MAX_CONTENT_BYTES / 1000)} KB)`,
      413,
      "CONTENT_TOO_LARGE"
    );
  }
};

const findPageById = async (id, context, columns = FULL_COLUMNS) => {
  const { data, error } = await supabase.from("cms_pages").select(columns).eq("id", id).maybeSingle();
  if (error) throwDbError(context, error);
  return data;
};

const requirePage = async (id, context, columns = FULL_COLUMNS) => {
  const page = await findPageById(id, context, columns);
  if (!page) throw pageNotFound();
  return page;
};

const suffixSlug = (base, number) => {
  const tail = `-${number}`;
  const head = base.slice(0, CMS_SLUG_MAX_LENGTH - tail.length).replace(/-+$/g, "");
  return `${head || CMS_SLUG_FALLBACK}${tail}`;
};

// Slug otomatis dari judul. Bila sudah dipakai atau dicadangkan, ditambah sufiks -2, -3, dst.
const pickAvailableSlug = async (title) => {
  const base = slugify(title, CMS_SLUG_MAX_LENGTH, CMS_SLUG_FALLBACK);
  const { data, error } = await supabase
    .from("cms_pages")
    .select("slug")
    .ilike("slug", `${escapeLikeTerm(base)}%`);
  if (error) throwDbError("cms_pages: cek slug", error);

  const taken = new Set((data || []).map((row) => row.slug));
  const isFree = (slug) => !taken.has(slug) && !RESERVED_PAGE_SLUGS.includes(slug);

  if (isFree(base)) return base;
  for (let number = 2; number < 1000; number += 1) {
    const candidate = suffixSlug(base, number);
    if (isFree(candidate)) return candidate;
  }
  throw new AppError("Tidak dapat membuat slug unik otomatis. Isi slug secara manual", 409, "SLUG_TAKEN");
};

// Compare-and-set: ubah baris HANYA bila updated_at masih sama dengan yang dilihat admin.
// 0 baris terubah berarti halamannya hilang (404) atau sudah diubah pihak lain (409).
const updateWithVersionCheck = async ({ id, expectedUpdatedAt, patch, context }) => {
  const { data, error } = await supabase
    .from("cms_pages")
    .update(patch)
    .eq("id", id)
    .eq("updated_at", expectedUpdatedAt)
    .select(FULL_COLUMNS);

  if (error) {
    if (error.code === UNIQUE_VIOLATION) throw slugTaken();
    throwDbError(context, error);
  }
  if (data && data.length > 0) return data[0];

  const stillThere = await findPageById(id, `${context} (cek keberadaan)`, "id");
  if (!stillThere) throw pageNotFound();
  throw pageConflict();
};

// ---------------------------------------------------------------------
// Admin: daftar, detail, buat, ubah draft, hapus
// ---------------------------------------------------------------------
const listPages = async ({ page, limit, status, search }) => {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const applyFilters = (query) => {
    let filtered = query;
    if (status) filtered = filtered.eq("status", status);
    if (search) filtered = filtered.ilike("title", `%${escapeLikeTerm(search)}%`);
    return filtered;
  };

  let { data, count, error } = await applyFilters(
    supabase.from("cms_pages").select(SUMMARY_COLUMNS, { count: "exact" })
  )
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  // Halaman di luar jumlah data bukan kesalahan: kembalikan daftar kosong.
  if (error && error.code === RANGE_NOT_SATISFIABLE) {
    const counted = await applyFilters(
      supabase.from("cms_pages").select("id", { count: "exact", head: true })
    );
    if (counted.error) throwDbError("cms_pages: hitung total", counted.error);
    data = [];
    count = counted.count ?? 0;
    error = null;
  }
  if (error) throwDbError("cms_pages: daftar", error);

  const total = count ?? 0;
  return {
    items: data.map(serializePageSummary),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

const getPage = async (id) => serializePage(await requirePage(id, "cms_pages: detail"));

const createPage = async ({ title, slug, description }, adminId) => {
  const content = { title, description: description ?? "", blocks: [] };
  const explicitSlug = Boolean(slug);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const finalSlug = explicitSlug ? slug : await pickAvailableSlug(title);
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from("cms_pages")
      .insert({
        slug: finalSlug,
        status: "draft",
        title: content.title,
        draft: content,
        published: null,
        draft_updated_at: now,
        created_by: adminId,
        updated_by: adminId,
        created_at: now,
        updated_at: now,
      })
      .select(FULL_COLUMNS)
      .single();

    if (!error) return serializePage(data);
    if (error.code === UNIQUE_VIOLATION) {
      if (explicitSlug) throw slugTaken();
      continue; // balapan antar-admin pada slug otomatis: pilih ulang
    }
    throwDbError("cms_pages: buat", error);
  }
  throw slugTaken();
};

const updatePage = async (id, body, adminId) => {
  const existing = await requirePage(id, "cms_pages: ambil untuk ubah");
  const contentChanged = ["title", "description", "blocks"].some((key) => body[key] !== undefined);

  const now = new Date().toISOString();
  const patch = { updated_at: now, updated_by: adminId };

  if (contentChanged) {
    const nextDraft = {
      title: body.title ?? existing.draft.title,
      description: body.description ?? existing.draft.description ?? "",
      blocks: body.blocks ?? existing.draft.blocks ?? [],
    };
    assertContentSize(nextDraft);
    patch.draft = nextDraft;
    patch.title = nextDraft.title;
    patch.draft_updated_at = now;
  }
  if (body.slug !== undefined) patch.slug = body.slug;

  const row = await updateWithVersionCheck({
    id,
    expectedUpdatedAt: body.updatedAt,
    patch,
    context: "cms_pages: ubah draft",
  });
  return serializePage(row);
};

const deletePage = async (id) => {
  // Versi dan item menu yang menaut ke halaman ini ikut terhapus (ON DELETE CASCADE).
  const { data, error } = await supabase.from("cms_pages").delete().eq("id", id).select("id");
  if (error) throwDbError("cms_pages: hapus", error);
  if (!data || data.length === 0) throw pageNotFound();
};

// ---------------------------------------------------------------------
// Admin: publish, unpublish, riwayat versi, restore
// ---------------------------------------------------------------------
const issuesToDetails = (issues) =>
  issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }));

const nextVersionNumber = async (pageId) => {
  const { data, error } = await supabase
    .from("cms_page_versions")
    .select("version_no")
    .eq("page_id", pageId)
    .order("version_no", { ascending: false })
    .range(0, 0);
  if (error) throwDbError("cms_page_versions: nomor berikutnya", error);
  return data && data.length > 0 ? data[0].version_no + 1 : 1;
};

// Menyimpan snapshot versi. Dipanggil SETELAH halaman terbit; kegagalan tidak membatalkan publish.
const recordVersion = async ({ pageId, content, note, adminId }) => {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const versionNo = await nextVersionNumber(pageId);
      const { error } = await supabase.from("cms_page_versions").insert({
        page_id: pageId,
        version_no: versionNo,
        content,
        note: note || null,
        created_by: adminId,
      });
      if (!error) {
        const cutoff = versionNo - VERSION_RETENTION;
        if (cutoff >= 1) {
          const pruned = await supabase
            .from("cms_page_versions")
            .delete()
            .eq("page_id", pageId)
            .lte("version_no", cutoff);
          if (pruned.error) {
            console.error(`[CMS] pangkas versi lama gagal (page ${pageId}): ${pruned.error.message}`);
          }
        }
        return versionNo;
      }
      if (error.code !== UNIQUE_VIOLATION) {
        console.error(`[CMS] simpan riwayat versi gagal (page ${pageId}): ${error.message} (kode: ${error.code || "-"})`);
        return null;
      }
      // nomor versi bentrok dengan publish lain yang bersamaan: ulangi dengan nomor baru
    } catch (err) {
      console.error(`[CMS] simpan riwayat versi gagal (page ${pageId}): ${err && err.message}`);
      return null;
    }
  }
  console.error(`[CMS] simpan riwayat versi gagal setelah 3 percobaan (page ${pageId})`);
  return null;
};

const publishPage = async (id, { updatedAt, note }, adminId) => {
  const page = await requirePage(id, "cms_pages: ambil untuk publish");

  // Draft di database diperiksa ulang dengan aturan TERBARU (aturan blok bisa berubah sejak disimpan).
  const parsed = pageContentSchema.safeParse(page.draft);
  if (!parsed.success) {
    throw new AppError(
      "Draft tidak lagi memenuhi aturan terbaru. Buka editor, simpan ulang, lalu coba lagi",
      422,
      "PAGE_DRAFT_INVALID",
      issuesToDetails(parsed.error.issues)
    );
  }
  const content = parsed.data;

  const problems = findPublishProblems(content);
  if (problems.length > 0) {
    throw new AppError("Halaman belum layak dipublikasikan", 422, "PAGE_NOT_PUBLISHABLE", problems);
  }
  assertContentSize(content);

  const now = new Date().toISOString();
  const row = await updateWithVersionCheck({
    id,
    expectedUpdatedAt: updatedAt,
    patch: {
      status: "published",
      published: content,
      published_at: now,
      published_by: adminId,
      updated_at: now,
      updated_by: adminId,
    },
    context: "cms_pages: publish",
  });

  const versionNo = await recordVersion({ pageId: id, content, note, adminId });
  return {
    page: serializePage(row),
    versionNo,
    warning:
      versionNo === null
        ? "Halaman sudah terbit, tetapi riwayat versi gagal disimpan. Coba publish ulang bila riwayat ini penting"
        : undefined,
  };
};

const unpublishPage = async (id, adminId) => {
  const page = await requirePage(id, "cms_pages: ambil untuk unpublish");
  if (page.status === "draft") return serializePage(page); // sudah draft: idempoten

  const now = new Date().toISOString();
  const row = await updateWithVersionCheck({
    id,
    expectedUpdatedAt: page.updated_at,
    patch: { status: "draft", updated_at: now, updated_by: adminId },
    context: "cms_pages: unpublish",
  });
  return serializePage(row);
};

const listVersions = async (pageId) => {
  await requirePage(pageId, "cms_pages: cek untuk riwayat", "id");
  const { data, error } = await supabase
    .from("cms_page_versions")
    .select("version_no, note, created_at")
    .eq("page_id", pageId)
    .order("version_no", { ascending: false });
  if (error) throwDbError("cms_page_versions: daftar", error);
  return (data || []).map(serializeVersionSummary);
};

const findVersion = async (pageId, versionNo) => {
  await requirePage(pageId, "cms_pages: cek untuk versi", "id");
  const { data, error } = await supabase
    .from("cms_page_versions")
    .select("version_no, note, created_at, content")
    .eq("page_id", pageId)
    .eq("version_no", versionNo)
    .maybeSingle();
  if (error) throwDbError("cms_page_versions: detail", error);
  if (!data) throw versionNotFound();
  return data;
};

const getVersion = async (pageId, versionNo) => {
  const row = await findVersion(pageId, versionNo);
  return { ...serializeVersionSummary(row), content: serializeContent(row.content) };
};

// Memuat sebuah versi ke DRAFT. Tidak langsung live; admin tetap harus publish.
const restoreVersion = async (id, { updatedAt, versionNo }, adminId) => {
  const row = await findVersion(id, versionNo);

  const parsed = pageContentSchema.safeParse(row.content);
  if (!parsed.success) {
    throw new AppError(
      "Versi ini tidak lagi memenuhi aturan konten terbaru dan tidak dapat dipulihkan",
      422,
      "PAGE_VERSION_INVALID",
      issuesToDetails(parsed.error.issues)
    );
  }
  assertContentSize(parsed.data);

  const now = new Date().toISOString();
  const updated = await updateWithVersionCheck({
    id,
    expectedUpdatedAt: updatedAt,
    patch: {
      draft: parsed.data,
      title: parsed.data.title,
      draft_updated_at: now,
      updated_at: now,
      updated_by: adminId,
    },
    context: "cms_pages: restore versi",
  });
  return serializePage(updated);
};

// ---------------------------------------------------------------------
// Publik
// ---------------------------------------------------------------------
const getPublishedPageBySlug = async (slug) => {
  const { data, error } = await supabase
    .from("cms_pages")
    .select("slug, status, published, published_at")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throwDbError("cms_pages: baca publik", error);
  if (!data || !data.published) throw pageNotFound();
  return serializePublicPage(data);
};

module.exports = {
  listPages,
  getPage,
  createPage,
  updatePage,
  deletePage,
  publishPage,
  unpublishPage,
  listVersions,
  getVersion,
  restoreVersion,
  getPublishedPageBySlug,
  requirePage,
};
