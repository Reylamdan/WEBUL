// Logika bisnis menu navigasi dinamis (khusus admin utama).
//
// Mode terkelola (managed): bila ada item ber-builtin_key, SELURUH navbar dibaca dari tabel ini dan menu
// bawaan di kode frontend hanya dipakai sebagai cadangan. Pada mode ini hanya parentId yang dipakai.
//
// Item menu bisa menaut ke halaman CMS (pageId), ke path/URL (href), atau tanpa tautan
// (induk dropdown). Item bisa berada di:
//   - tingkat atas (parentId = null dan staticParentId = null),
//   - di bawah item dinamis lain (parentId), atau
//   - di dalam dropdown menu bawaan frontend (staticParentId, mis. "profil").
// Jumlah item kecil (maks MENU_LIMITS.MAX_ITEMS), jadi struktur dicek di memori.
const supabase = require("../config/supabase");
const { randomUUID } = require("crypto");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { MENU_LIMITS, PUBLIC_PAGE_PATH_PREFIX } = require("../config/cms");

const MENU_COLUMNS =
  "id, label, page_id, href, parent_id, static_parent_id, builtin_key, sort_order, is_visible, open_new_tab, created_at, updated_at";

const menuNotFound = () => new AppError("Item menu tidak ditemukan", 404, "MENU_ITEM_NOT_FOUND");
const invalidStructure = (message) => new AppError(message, 400, "MENU_INVALID_STRUCTURE");

// ---------------------------------------------------------------------
// Pengambilan data
// ---------------------------------------------------------------------
const loadAllItems = async (context) => {
  const { data, error } = await supabase
    .from("cms_menu_items")
    .select(MENU_COLUMNS)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throwDbError(context, error);
  return data || [];
};

const loadPagesByIds = async (ids, context) => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase
    .from("cms_pages")
    .select("id, slug, title, status")
    .in("id", unique);
  if (error) throwDbError(context, error);
  return new Map((data || []).map((page) => [page.id, page]));
};

const assertPageExists = async (pageId) => {
  const pages = await loadPagesByIds([pageId], "cms_pages: cek halaman untuk menu");
  if (!pages.has(pageId)) {
    throw new AppError("Halaman yang dipilih tidak ditemukan", 400, "MENU_PAGE_NOT_FOUND");
  }
};

// ---------------------------------------------------------------------
// Validasi struktur pohon (berlaku untuk seluruh daftar item)
// ---------------------------------------------------------------------
const siblingKey = (item) =>
  item.parent_id ? `p:${item.parent_id}` : item.static_parent_id ? `s:${item.static_parent_id}` : "root";

const assertValidStructure = (items) => {
  const map = new Map(items.map((item) => [item.id, item]));

  for (const item of items) {
    if (item.parent_id && item.static_parent_id) {
      throw invalidStructure("Item menu tidak boleh punya induk dinamis dan induk statis sekaligus");
    }

    let depth = 1;
    let current = item;
    const seen = new Set([item.id]);
    while (current.parent_id) {
      if (seen.has(current.parent_id)) {
        throw invalidStructure("Struktur menu tidak valid: item tidak boleh menjadi induk dirinya sendiri (siklus)");
      }
      seen.add(current.parent_id);
      const parent = map.get(current.parent_id);
      if (!parent) throw invalidStructure("Induk menu tidak ditemukan");
      depth += 1;
      current = parent;
    }
    if (depth > MENU_LIMITS.MAX_DEPTH) {
      throw invalidStructure(`Menu terlalu dalam (maksimal ${MENU_LIMITS.MAX_DEPTH} tingkat)`);
    }
  }
};

const nextSortOrder = (items, candidate) => {
  const key = siblingKey(candidate);
  const siblings = items.filter((item) => item.id !== candidate.id && siblingKey(item) === key);
  return siblings.length === 0 ? 0 : Math.max(...siblings.map((item) => item.sort_order)) + 1;
};

const isManaged = (items) => items.some((item) => item.builtin_key);

const assertNoStaticParentWhenManaged = (items, staticParentId) => {
  if (staticParentId && isManaged(items)) {
    throw invalidStructure("Navbar sudah dikelola penuh: gunakan induk menu (parentId), bukan induk menu bawaan (staticParentId)");
  }
};

// Menaruh `movedId` sebelum `beforeId` (null = paling akhir) di antara saudaranya, lalu menomori ulang
// semua saudara 0..n-1. Mengembalikan daftar { id, sort_order } yang berubah.
const planPlacement = (items, movedId, beforeId) => {
  const moved = items.find((item) => item.id === movedId);
  const key = siblingKey(moved);
  const siblings = items
    .filter((item) => siblingKey(item) === key)
    .sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at)));
  const others = siblings.filter((item) => item.id !== movedId);
  let index = others.length;
  if (beforeId) {
    index = others.findIndex((item) => item.id === beforeId);
    if (index < 0) throw invalidStructure("Posisi tidak valid: item pembanding harus berada di induk yang sama");
  }
  const ordered = [...others.slice(0, index), moved, ...others.slice(index)];
  return ordered
    .map((item, position) => ({ id: item.id, sort_order: position, changed: item.sort_order !== position }))
    .filter((entry) => entry.changed);
};

const applyPlacement = async (changes, adminId) => {
  const now = new Date().toISOString();
  for (const change of changes) {
    const { error } = await supabase
      .from("cms_menu_items")
      .update({ sort_order: change.sort_order, updated_by: adminId, updated_at: now })
      .eq("id", change.id);
    if (error) throwDbError("cms_menu_items: simpan posisi", error);
  }
};

// ---------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------
const serializeMenuItem = (row, pages) => {
  const page = row.page_id ? pages.get(row.page_id) : null;
  return {
    id: row.id,
    label: row.label,
    pageId: row.page_id ?? null,
    href: row.href ?? null,
    parentId: row.parent_id ?? null,
    staticParentId: row.static_parent_id ?? null,
    builtinKey: row.builtin_key ?? null,
    isBuiltin: Boolean(row.builtin_key),
    sortOrder: row.sort_order,
    isVisible: row.is_visible,
    openNewTab: row.open_new_tab,
    page: page ? { id: page.id, title: page.title, slug: page.slug, status: page.status } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const serializeMany = async (rows, context) => {
  const pages = await loadPagesByIds(rows.map((row) => row.page_id), context);
  return rows.map((row) => serializeMenuItem(row, pages));
};

// ---------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------
const listItems = async () => {
  const rows = await loadAllItems("cms_menu_items: daftar");
  return serializeMany(rows, "cms_pages: judul halaman untuk menu");
};

const createItem = async (body, adminId) => {
  const items = await loadAllItems("cms_menu_items: ambil untuk tambah");
  if (items.length >= MENU_LIMITS.MAX_ITEMS) {
    throw new AppError(`Jumlah item menu maksimal ${MENU_LIMITS.MAX_ITEMS}`, 400, "MENU_LIMIT_REACHED");
  }

  if (body.pageId) await assertPageExists(body.pageId);
  assertNoStaticParentWhenManaged(items, body.staticParentId);

  const candidate = {
    id: "__baru__",
    parent_id: body.parentId ?? null,
    static_parent_id: body.staticParentId ?? null,
  };
  if (candidate.parent_id && !items.some((item) => item.id === candidate.parent_id)) {
    throw new AppError("Induk menu tidak ditemukan", 400, "MENU_PARENT_NOT_FOUND");
  }
  assertValidStructure([...items, candidate]);

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("cms_menu_items")
    .insert({
      label: body.label,
      page_id: body.pageId ?? null,
      href: body.href ?? null,
      parent_id: candidate.parent_id,
      static_parent_id: candidate.static_parent_id,
      sort_order: nextSortOrder(items, candidate),
      is_visible: body.isVisible ?? true,
      open_new_tab: body.openNewTab ?? false,
      created_by: adminId,
      updated_by: adminId,
      created_at: now,
      updated_at: now,
    })
    .select(MENU_COLUMNS)
    .single();
  if (error) throwDbError("cms_menu_items: tambah", error);

  if (body.beforeId) {
    const withNew = [...items, data];
    await applyPlacement(planPlacement(withNew, data.id, body.beforeId), adminId);
    const [fresh] = await loadAllItems("cms_menu_items: baca setelah tambah").then((all) => all.filter((row) => row.id === data.id));
    const [item] = await serializeMany([fresh || data], "cms_pages: judul halaman untuk menu");
    return item;
  }

  const [item] = await serializeMany([data], "cms_pages: judul halaman untuk menu");
  return item;
};

const updateItem = async (id, body, adminId) => {
  const items = await loadAllItems("cms_menu_items: ambil untuk ubah");
  const existing = items.find((item) => item.id === id);
  if (!existing) throw menuNotFound();

  const next = { ...existing };
  if (body.label !== undefined) next.label = body.label;
  if (body.isVisible !== undefined) next.is_visible = body.isVisible;
  if (body.openNewTab !== undefined) next.open_new_tab = body.openNewTab;

  // Tujuan tautan: mengirim salah satu yang non-null otomatis mengosongkan yang lain.
  if (body.pageId !== undefined) {
    next.page_id = body.pageId;
    if (body.pageId) next.href = null;
  }
  if (body.href !== undefined) {
    next.href = body.href;
    if (body.href) next.page_id = null;
  }
  // Induk: sama, induk dinamis dan statis saling menggantikan.
  if (body.parentId !== undefined) {
    next.parent_id = body.parentId;
    if (body.parentId) next.static_parent_id = null;
  }
  if (body.staticParentId !== undefined) {
    next.static_parent_id = body.staticParentId;
    if (body.staticParentId) next.parent_id = null;
  }

  if (body.staticParentId !== undefined) assertNoStaticParentWhenManaged(items, body.staticParentId);
  if (next.page_id && next.page_id !== existing.page_id) await assertPageExists(next.page_id);
  if (next.parent_id && !items.some((item) => item.id === next.parent_id)) {
    throw new AppError("Induk menu tidak ditemukan", 400, "MENU_PARENT_NOT_FOUND");
  }
  assertValidStructure(items.map((item) => (item.id === id ? next : item)));

  // Pindah kelompok saudara: taruh di urutan paling akhir kelompok baru.
  if (siblingKey(next) !== siblingKey(existing)) {
    next.sort_order = nextSortOrder(items, next);
  }

  const { data, error } = await supabase
    .from("cms_menu_items")
    .update({
      label: next.label,
      page_id: next.page_id ?? null,
      href: next.href ?? null,
      parent_id: next.parent_id ?? null,
      static_parent_id: next.static_parent_id ?? null,
      sort_order: next.sort_order,
      is_visible: next.is_visible,
      open_new_tab: next.open_new_tab,
      updated_by: adminId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(MENU_COLUMNS);
  if (error) throwDbError("cms_menu_items: ubah", error);
  if (!data || data.length === 0) throw menuNotFound();

  // Posisi eksplisit ("taruh sebelum ..."): hanya bila diminta (beforeId dikirim, termasuk null = paling akhir).
  if (body.beforeId !== undefined) {
    const after = items.map((row) => (row.id === id ? { ...next, id } : row));
    await applyPlacement(planPlacement(after, id, body.beforeId), adminId);
    const fresh = (await loadAllItems("cms_menu_items: baca setelah pindah")).find((row) => row.id === id);
    const [moved] = await serializeMany([fresh || data[0]], "cms_pages: judul halaman untuk menu");
    return moved;
  }

  const [item] = await serializeMany([data[0]], "cms_pages: judul halaman untuk menu");
  return item;
};

const deleteItem = async (id) => {
  // Anak item ikut terhapus (ON DELETE CASCADE).
  const { data, error } = await supabase.from("cms_menu_items").delete().eq("id", id).select("id");
  if (error) throwDbError("cms_menu_items: hapus", error);
  if (!data || data.length === 0) throw menuNotFound();
};

// Atur ulang urutan/induk banyak item sekaligus. Seluruh hasil akhir divalidasi dulu;
// pembaruan baris dilakukan berurutan (tanpa transaksi), hanya untuk baris yang berubah.
const reorderItems = async (entries, adminId) => {
  const items = await loadAllItems("cms_menu_items: ambil untuk urutan");
  const byId = new Map(items.map((item) => [item.id, item]));

  const unknown = entries.filter((entry) => !byId.has(entry.id));
  if (unknown.length > 0) {
    throw new AppError("Ada item menu yang tidak ditemukan", 400, "MENU_ITEM_NOT_FOUND", unknown.map((entry) => ({ field: "items.id", message: `Item ${entry.id} tidak ditemukan` })));
  }

  const changes = [];
  const nextItems = items.map((item) => {
    const entry = entries.find((candidate) => candidate.id === item.id);
    if (!entry) return item;
    const next = {
      ...item,
      parent_id: entry.parentId,
      static_parent_id: entry.staticParentId,
      sort_order: entry.sortOrder,
    };
    if (
      next.parent_id !== item.parent_id ||
      next.static_parent_id !== item.static_parent_id ||
      next.sort_order !== item.sort_order
    ) {
      changes.push(next);
    }
    return next;
  });

  if (isManaged(items) && entries.some((entry) => entry.staticParentId)) {
    throw invalidStructure("Navbar sudah dikelola penuh: gunakan induk menu (parentId), bukan induk menu bawaan (staticParentId)");
  }
  assertValidStructure(nextItems);

  const now = new Date().toISOString();
  for (const change of changes) {
    const { error } = await supabase
      .from("cms_menu_items")
      .update({
        parent_id: change.parent_id,
        static_parent_id: change.static_parent_id,
        sort_order: change.sort_order,
        updated_by: adminId,
        updated_at: now,
      })
      .eq("id", change.id);
    if (error) throwDbError("cms_menu_items: simpan urutan", error);
  }

  return listItems();
};

// ---------------------------------------------------------------------
// Kelola seluruh navbar: menyalin menu bawaan (pohon dari frontend) ke tabel sebagai item biasa.
//  - Aman diulang: item yang key-nya sudah ada tidak diubah (jadi nama/posisi hasil edit admin utuh);
//    hanya item yang BELUM ada (belum pernah disalin atau sudah dihapus admin) yang ditambahkan.
//  - Item buatan admin yang semula berada di dalam dropdown bawaan (staticParentId) dipindahkan menjadi
//    anak dari item bawaan yang sesuai, dan diurutkan setelah item bawaan.
// ---------------------------------------------------------------------
const flattenDefaults = (nodes, parentKey = null, out = []) => {
  nodes.forEach((node, order) => {
    out.push({ key: node.key, label: node.label, href: node.href ?? null, parentKey, order });
    flattenDefaults(node.children || [], node.key, out);
  });
  return out;
};

const syncDefaults = async (tree, adminId) => {
  const items = await loadAllItems("cms_menu_items: ambil untuk sinkron bawaan");
  const existingByKey = new Map(items.filter((item) => item.builtin_key).map((item) => [item.builtin_key, item]));

  const flat = flattenDefaults(tree);
  const missing = flat.filter((node) => !existingByKey.has(node.key));

  if (items.length + missing.length > MENU_LIMITS.MAX_ITEMS) {
    throw new AppError(`Jumlah item menu maksimal ${MENU_LIMITS.MAX_ITEMS}`, 400, "MENU_LIMIT_REACHED");
  }

  const idByKey = new Map([...existingByKey].map(([key, item]) => [key, item.id]));
  for (const node of missing) idByKey.set(node.key, randomUUID());

  const now = new Date().toISOString();
  const rows = missing.map((node) => ({
    id: idByKey.get(node.key),
    label: node.label,
    href: node.href,
    parent_id: node.parentKey ? idByKey.get(node.parentKey) : null,
    static_parent_id: null,
    builtin_key: node.key,
    sort_order: node.order,
    is_visible: true,
    open_new_tab: false,
    created_by: adminId,
    updated_by: adminId,
    created_at: now,
    updated_at: now,
  }));

  // Item buatan admin yang masih memakai induk bawaan lama (staticParentId) -> jadi anak item bawaan itu.
  const legacy = items
    .filter((item) => item.static_parent_id)
    .sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at)));
  const legacyUpdates = [];
  const firstTime = existingByKey.size === 0;
  const nextOrder = new Map(); // parentId -> sort_order berikutnya
  const orderFor = (parentId) => {
    if (!nextOrder.has(parentId)) {
      // Tingkat atas pada penyalinan pertama: mulai setelah item bawaan (item lama sengaja diabaikan,
      // sebab justru akan ditaruh SETELAH item bawaan).
      const existing = parentId === null && firstTime ? [] : items.filter((item) => item.parent_id === parentId && !item.static_parent_id);
      const siblings = [...existing, ...rows.filter((row) => row.parent_id === parentId)];
      nextOrder.set(parentId, siblings.length === 0 ? 0 : Math.max(...siblings.map((item) => item.sort_order)) + 1);
    }
    const value = nextOrder.get(parentId);
    nextOrder.set(parentId, value + 1);
    return value;
  };
  for (const item of legacy) {
    const parentId = idByKey.get(item.static_parent_id) ?? null;
    legacyUpdates.push({ id: item.id, parent_id: parentId, sort_order: orderFor(parentId) });
  }
  // Penyalinan pertama: item buatan admin di tingkat atas ikut diurutkan setelah menu bawaan.
  if (firstTime) {
    const customTop = items
      .filter((item) => !item.parent_id && !item.static_parent_id)
      .sort((a, b) => a.sort_order - b.sort_order || String(a.created_at).localeCompare(String(b.created_at)));
    for (const item of customTop) legacyUpdates.push({ id: item.id, parent_id: null, sort_order: orderFor(null) });
  }

  // Validasi hasil akhir sebelum menulis apa pun.
  const projected = [
    ...items.map((item) => {
      const update = legacyUpdates.find((entry) => entry.id === item.id);
      return update ? { ...item, parent_id: update.parent_id, static_parent_id: null } : item;
    }),
    ...rows,
  ];
  assertValidStructure(projected);

  if (rows.length > 0) {
    // Satu perintah INSERT: induk dan anak masuk bersamaan (pengecekan FK dilakukan di akhir perintah).
    const { error } = await supabase.from("cms_menu_items").insert(rows);
    if (error) throwDbError("cms_menu_items: salin menu bawaan", error);
  }
  for (const update of legacyUpdates) {
    const { error } = await supabase
      .from("cms_menu_items")
      .update({ parent_id: update.parent_id, static_parent_id: null, sort_order: update.sort_order, updated_by: adminId, updated_at: now })
      .eq("id", update.id);
    if (error) throwDbError("cms_menu_items: pindahkan item lama ke induk bawaan", error);
  }

  return { inserted: rows.length, moved: legacy.length, items: await listItems() };
};

// ---------------------------------------------------------------------
// Publik: pohon menu siap pakai
//   - hanya item terlihat (is_visible) yang induknya juga terlihat,
//   - item yang menaut ke halaman BELUM published disembunyikan (beserta anak-anaknya),
//   - induk tanpa tautan dan tanpa anak yang tampil disembunyikan.
// ---------------------------------------------------------------------
const getPublicMenu = async () => {
  const { data, error } = await supabase
    .from("cms_menu_items")
    .select(MENU_COLUMNS)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throwDbError("cms_menu_items: menu publik", error);
  const allRows = data || [];
  const managed = isManaged(allRows);
  // Item tersembunyi tidak ikut; anak dari induk tersembunyi otomatis tak terjangkau.
  const rows = allRows.filter((row) => row.is_visible);

  const pages = await loadPagesByIds(rows.map((row) => row.page_id), "cms_pages: halaman untuk menu publik");

  const childrenOf = new Map();
  for (const row of rows) {
    if (!row.parent_id) continue;
    if (!childrenOf.has(row.parent_id)) childrenOf.set(row.parent_id, []);
    childrenOf.get(row.parent_id).push(row);
  }

  const resolveHref = (row) => {
    if (row.page_id) {
      const page = pages.get(row.page_id);
      return page && page.status === "published" ? `${PUBLIC_PAGE_PATH_PREFIX}/${page.slug}` : undefined;
    }
    return row.href ?? null;
  };

  const buildNode = (row, ancestors) => {
    const href = resolveHref(row);
    if (href === undefined) return null; // halaman belum terbit
    if (ancestors.has(row.id)) return null; // pengaman siklus (struktur sudah divalidasi saat simpan)

    const nextAncestors = new Set(ancestors).add(row.id);
    const children = (childrenOf.get(row.id) || [])
      .map((child) => buildNode(child, nextAncestors))
      .filter(Boolean);

    if (href === null && children.length === 0) return null;
    return { id: row.id, key: row.builtin_key ?? null, label: row.label, href, openNewTab: row.open_new_tab, children };
  };

  const topLevel = [];
  const underStatic = {};
  for (const row of rows) {
    if (row.parent_id) continue;
    const node = buildNode(row, new Set());
    if (!node) continue;
    if (row.static_parent_id) {
      if (managed) continue; // pada mode terkelola induk bawaan tidak dipakai lagi (sudah dipindah saat sinkron)
      if (!underStatic[row.static_parent_id]) underStatic[row.static_parent_id] = [];
      underStatic[row.static_parent_id].push(node);
    } else {
      topLevel.push(node);
    }
  }

  return { managed, topLevel, underStatic };
};

module.exports = {
  listItems,
  createItem,
  updateItem,
  deleteItem,
  reorderItems,
  syncDefaults,
  getPublicMenu,
};
