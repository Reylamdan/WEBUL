// Pengujian OFFLINE fitur CMS halaman kustom + menu dinamis
// (/api/admin/cms/*, /api/pages/:slug, /api/menu).
//
//   npm run test:cms        (atau: node scripts/testCmsPages.js)
//
// Supabase diganti versi palsu di memori: TIDAK ada jaringan, kredensial, atau data asli tersentuh.
// Request dikirim lewat HTTP sungguhan ke app Express dengan SESI ADMIN SUNGGUHAN (cookie + CSRF),
// sehingga requireAdmin, requireMaster, validator, rate limiter, controller, dan service ikut teruji.
//
// TIDAK dicakup (butuh PostgreSQL/Supabase asli): constraint/RLS/cascade SQL dari migration. Itu
// diuji terpisah terhadap PostgreSQL sungguhan (lihat README-CMS.md) dan oleh file cek
// supabase/checks/20261212_verify_cms_privileges.sql di Supabase Anda.

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-role-key";
process.env.JWT_SECRET = "test-secret-".padEnd(48, "x");
process.env.FRONTEND_URL = "http://localhost:3000";

const assert = require("node:assert/strict");
const path = require("node:path");
const sharp = require("sharp");

const { createFakeSupabase } = require("./lib/fakeSupabase");
const sb = createFakeSupabase();
const supabasePath = sb.install();
const { db, faults, hooks, legacy } = sb;

const logs = [];
console.error = (...a) => logs.push(a.join(" "));

const loadFreshApp = () => {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(__dirname, "..", "src")) && key !== supabasePath) delete require.cache[key];
  }
  delete require.cache[require.resolve("../app")];
  return require("../app");
};

const MASTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PMB_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MISSING = "123e4567-e89b-42d3-a456-426614174000";
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`  OK    ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`  GAGAL ${name}\n        ${String(e.message).split("\n").slice(0, 6).join("\n        ")}`);
  }
};

(async () => {
  const { issueSession, authHeaders } = require("./lib/adminAuthTestKit");

  // App dimuat ulang di tiap bagian supaya pembatas laju global (300 request/IP) tidak menghalangi
  // banyaknya request uji. Database palsu dan sesi admin tetap sama.
  let server = null;
  let base = "";
  const restart = async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    const app = loadFreshApp();
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
  };
  await restart();

  const resetAll = () => {
    for (const key of Object.keys(db)) delete db[key];
    db.admins = [
      { id: MASTER_ID, name: "Admin Utama", email: "utama@example.com", role: "admin_utama", is_active: true, session_version: 0 },
      { id: PMB_ID, name: "Admin PMB", email: "pmb@example.com", role: "admin_pmb", is_active: true, session_version: 0 },
    ];
    db.cms_pages = [];
    db.cms_page_versions = [];
    db.cms_menu_items = [];
    db.cms_footer_settings = [];
  };
  // Sesi admin sungguhan (baris admin_sessions + JWT ber-sid + CSRF). Objeknya dipertahankan dan
  // diisi ulang setiap kali database direset, supaya helper di bawah selalu memakai sesi yang sah.
  const master = {};
  const pmb = {};
  const fresh = () => {
    resetAll();
    Object.assign(master, issueSession(db, MASTER_ID));
    Object.assign(pmb, issueSession(db, PMB_ID));
  };
  fresh();

  // ---------- helper HTTP ----------
  const call = async (method, url, { session = master, body, form, noCsrf = false } = {}) => {
    const headers = session ? authHeaders(session) : {};
    if (session && noCsrf) delete headers["X-CSRF-Token"];
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers, body: payload });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* bukan JSON */ }
    return { status: res.status, json, text };
  };
  const admin = (m, u, o) => call(m, `/api/admin/cms${u}`, o);
  const pub = (m, u) => call(m, `/api${u}`, { session: null });

  // ---------- builder data ----------
  const hero = (over = {}, id = "hero-1") => ({ type: "hero", props: { id, title: "Selamat Datang", ...over } });
  const richText = (html, id = "txt-1") => ({ type: "richText", props: { id, html } });
  const button = (over = {}, id = "btn-1") => ({ type: "button", props: { id, label: "Daftar", href: "/pmb", ...over } });
  const image = (over = {}, id = "img-1") => ({ type: "image", props: { id, imagePath: `cms/${uuid(1)}/${uuid(2)}.png`, alt: "Gedung rektorat", ...over } });

  const mkPage = async (title = "Halaman Uji", extra = {}) => {
    const r = await admin("POST", "/pages", { body: { title, ...extra } });
    assert.equal(r.status, 201, r.text);
    return r.json.data.page;
  };
  const save = (page, patch) => admin("PATCH", `/pages/${page.id}`, { body: { updatedAt: page.updatedAt, ...patch } });
  const saveOk = async (page, patch) => {
    const r = await save(page, patch);
    assert.equal(r.status, 200, r.text);
    return r.json.data.page;
  };
  const publishOk = async (page, note) => {
    const r = await admin("POST", `/pages/${page.id}/publish`, { body: { updatedAt: page.updatedAt, ...(note ? { note } : {}) } });
    assert.equal(r.status, 200, r.text);
    return r.json.data;
  };
  const publishedPage = async (title, blocks = [hero()]) => {
    const p = await mkPage(title);
    const s = await saveOk(p, { blocks });
    return (await publishOk(s)).page;
  };

  // =================================================================
  console.log("1. Akses: khusus admin_utama (otorisasi di backend)");
  await test("tanpa sesi -> 401 pada endpoint admin CMS", async () => {
    for (const [m, u] of [["GET", "/pages"], ["POST", "/pages"], ["GET", "/menu"], ["PUT", "/menu/order"]]) {
      const r = await admin(m, u, { session: null, body: m === "GET" ? undefined : {} });
      assert.equal(r.status, 401, `${m} ${u}`);
    }
  });
  await test("admin role lain (admin_pmb) -> 403 di SEMUA endpoint admin CMS, dan tidak ada data berubah", async () => {
    fresh();
    const p = await mkPage("Halaman Master");
    const id = p.id;
    const combos = [
      ["GET", "/pages"], ["POST", "/pages", { title: "Peretas" }], ["GET", `/pages/${id}`],
      ["PATCH", `/pages/${id}`, { updatedAt: p.updatedAt, title: "Diubah" }], ["DELETE", `/pages/${id}`],
      ["POST", `/pages/${id}/publish`, { updatedAt: p.updatedAt }], ["POST", `/pages/${id}/unpublish`, {}],
      ["POST", `/pages/${id}/restore`, { updatedAt: p.updatedAt, versionNo: 1 }],
      ["GET", `/pages/${id}/versions`], ["GET", `/pages/${id}/versions/1`],
      ["POST", `/pages/${id}/media`, undefined],
      ["GET", "/menu"], ["POST", "/menu", { label: "X", href: "/x" }], ["PUT", "/menu/order", { items: [] }],
      ["PATCH", `/menu/${MISSING}`, { label: "X" }], ["DELETE", `/menu/${MISSING}`],
    ];
    const before = JSON.stringify([db.cms_pages, db.cms_menu_items, db.cms_page_versions]);
    for (const [m, u, body] of combos) {
      const r = await admin(m, u, { session: pmb, body });
      assert.equal(r.status, 403, `${m} ${u} -> ${r.status} ${r.text}`);
    }
    assert.equal(JSON.stringify([db.cms_pages, db.cms_menu_items, db.cms_page_versions]), before);
  });
  await test("perubahan data tanpa token CSRF -> 403 (cookie saja tidak cukup)", async () => {
    fresh();
    const r = await admin("POST", "/pages", { body: { title: "Tanpa CSRF" }, noCsrf: true });
    assert.equal(r.status, 403, r.text);
    assert.equal(db.cms_pages.length, 0);
  });
  await test("admin_utama berhasil membaca daftar halaman -> 200", async () => {
    fresh();
    const r = await admin("GET", "/pages");
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.data.pagination, { page: 1, limit: 10, total: 0, totalPages: 0 });
  });

  // =================================================================
  await restart();
  console.log("\n2. Halaman: membuat, daftar, detail, hapus");
  await test("membuat halaman -> 201; slug otomatis dari judul; draft kosong; belum terbit", async () => {
    fresh();
    const p = await mkPage("Sejarah Singkat Kampus");
    assert.equal(p.slug, "sejarah-singkat-kampus");
    assert.equal(p.status, "draft");
    assert.equal(p.isPublished, false);
    assert.equal(p.hasUnpublishedChanges, false);
    assert.equal(p.publicPath, "/halaman/sejarah-singkat-kampus");
    assert.deepEqual(p.draft, { title: "Sejarah Singkat Kampus", description: "", blocks: [] });
    assert.equal(p.published, null);
    assert.ok(p.updatedAt && p.createdAt);
    assert.equal(db.cms_pages[0].created_by, MASTER_ID);
  });
  await test("judul sama -> slug otomatis diberi sufiks (-2, -3)", async () => {
    const a = await mkPage("Sejarah Singkat Kampus");
    const b = await mkPage("Sejarah Singkat Kampus");
    assert.equal(a.slug, "sejarah-singkat-kampus-2");
    assert.equal(b.slug, "sejarah-singkat-kampus-3");
  });
  await test("judul 'Admin' (slug dicadangkan) -> slug otomatis menjadi admin-2", async () => {
    const p = await mkPage("Admin");
    assert.equal(p.slug, "admin-2");
  });
  await test("slug eksplisit diterima; slug sudah dipakai -> 409 SLUG_TAKEN", async () => {
    const p = await mkPage("Pengumuman Khusus", { slug: "info-khusus" });
    assert.equal(p.slug, "info-khusus");
    // Fake Supabase tidak menegakkan UNIQUE untuk tabel cms_*; pelanggaran unik asli (23505) disimulasikan.
    // Keunikan slug itu sendiri DIUJI di PostgreSQL sungguhan (constraint cms_pages_slug_key).
    faults.push({ table: "cms_pages", op: "insert", error: { code: "23505", message: "dup" } });
    const r = await admin("POST", "/pages", { body: { title: "Lain", slug: "info-khusus" } });
    assert.equal(r.status, 409);
    assert.equal(r.json.code, "SLUG_TAKEN");
  });
  await test("balapan slug otomatis (23505 sekali) -> dicoba ulang otomatis dan berhasil 201", async () => {
    faults.push({ table: "cms_pages", op: "insert", error: { code: "23505", message: "dup" } });
    const r = await admin("POST", "/pages", { body: { title: "Balapan Slug Otomatis" } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.data.page.slug, "balapan-slug-otomatis");
  });
  await test("input tidak valid -> 400 VALIDATION_ERROR (slug dicadangkan, format salah, judul pendek, field asing)", async () => {
    const cases = [
      { title: "Halaman", slug: "admin" },
      { title: "Halaman", slug: "api" },
      { title: "Halaman", slug: "Huruf Besar" },
      { title: "Halaman", slug: "a--b" },
      { title: "H" },
      { slug: "tanpa-judul" },
      { title: "Halaman", status: "published" },
      { title: "Halaman", id: MISSING },
      { title: "Halaman", draft: {} },
      { title: "Halaman", description: "x".repeat(301) },
    ];
    for (const body of cases) {
      const r = await admin("POST", "/pages", { body });
      assert.equal(r.status, 400, JSON.stringify(body) + " -> " + r.text);
      assert.equal(r.json.code, "VALIDATION_ERROR");
    }
  });
  await test("HTML pada judul/deskripsi dibersihkan", async () => {
    const p = await mkPage("<b>Visi</b> <script>alert(1)</script>Misi", { description: "<img src=x onerror=alert(1)>Deskripsi" });
    assert.equal(p.draft.title, "Visi Misi");
    assert.equal(p.draft.description, "Deskripsi");
  });
  await test("daftar: paginasi, filter status, pencarian judul, halaman di luar jangkauan -> kosong (bukan error)", async () => {
    fresh();
    for (const t of ["Alpha Satu", "Beta Dua", "Alpha Tiga", "Gamma Empat", "Delta Lima"]) await mkPage(t);
    const all = await admin("GET", "/pages?limit=2&page=1");
    assert.equal(all.status, 200);
    assert.equal(all.json.data.items.length, 2);
    assert.deepEqual(all.json.data.pagination, { page: 1, limit: 2, total: 5, totalPages: 3 });
    const search = await admin("GET", "/pages?search=alpha");
    assert.equal(search.json.data.items.length, 2);
    assert.equal(search.json.data.pagination.total, 2);
    const drafts = await admin("GET", "/pages?status=draft");
    assert.equal(drafts.json.data.pagination.total, 5);
    const published = await admin("GET", "/pages?status=published");
    assert.equal(published.json.data.pagination.total, 0);
    const far = await admin("GET", "/pages?page=99&limit=2");
    assert.equal(far.status, 200);
    assert.deepEqual(far.json.data.items, []);
    assert.equal(far.json.data.pagination.total, 5);
    assert.equal((await admin("GET", "/pages?limit=1000")).status, 400);
    assert.equal((await admin("GET", "/pages?status=archived")).status, 400);
  });
  await test("daftar tidak memuat isi draft/published (ringan) dan tidak membocorkan kolom mentah", async () => {
    const r = await admin("GET", "/pages");
    const item = r.json.data.items[0];
    assert.ok(!("draft" in item) && !("published" in item));
    assert.ok(!/draft_updated_at|created_by|updated_at|published_at/.test(r.text));
  });
  await test("detail: 200 untuk id ada, 404 untuk id tak ada, 400 untuk id bukan UUID", async () => {
    const p = await mkPage("Detail Uji");
    const ok = await admin("GET", `/pages/${p.id}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.json.data.page.id, p.id);
    assert.equal((await admin("GET", `/pages/${MISSING}`)).status, 404);
    assert.equal((await admin("GET", "/pages/bukan-uuid")).status, 400);
  });
  await test("hapus -> 200; hapus lagi -> 404; halaman hilang dari database", async () => {
    const p = await mkPage("Akan Dihapus");
    const r = await admin("DELETE", `/pages/${p.id}`, { body: undefined });
    assert.equal(r.status, 200, r.text);
    assert.equal(db.cms_pages.some((x) => x.id === p.id), false);
    assert.equal((await admin("DELETE", `/pages/${p.id}`)).status, 404);
  });

  // =================================================================
  await restart();
  console.log("\n3. Mengubah draft + kunci optimistik");
  await test("PATCH menyimpan judul/deskripsi/blok ke draft; updatedAt dan draftUpdatedAt berubah", async () => {
    const p = await mkPage("Draft Uji");
    const s = await saveOk(p, { title: "Draft Uji Baru", description: "Deskripsi SEO", blocks: [hero(), richText("<p>Halo</p>")] });
    assert.equal(s.draft.title, "Draft Uji Baru");
    assert.equal(s.title, "Draft Uji Baru");
    assert.equal(s.draft.description, "Deskripsi SEO");
    assert.equal(s.draft.blocks.length, 2);
    assert.notEqual(s.updatedAt, p.updatedAt);
    assert.equal(s.slug, p.slug);
    assert.equal(db.cms_pages.find((x) => x.id === p.id).updated_by, MASTER_ID);
  });
  await test("updatedAt kedaluwarsa -> 409 PAGE_CONFLICT dan data TIDAK berubah", async () => {
    const p = await mkPage("Konflik Uji");
    const s1 = await saveOk(p, { title: "Versi Admin A" });
    const r = await save(p, { title: "Versi Admin B" }); // memakai updatedAt lama
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json.code, "PAGE_CONFLICT");
    const now = await admin("GET", `/pages/${p.id}`);
    assert.equal(now.json.data.page.draft.title, "Versi Admin A");
    assert.equal(now.json.data.page.updatedAt, s1.updatedAt);
  });
  await test("PATCH tanpa updatedAt, tanpa field perubahan, atau dengan field asing -> 400", async () => {
    const p = await mkPage("Validasi Patch");
    assert.equal((await admin("PATCH", `/pages/${p.id}`, { body: { title: "Tanpa updatedAt" } })).status, 400);
    assert.equal((await admin("PATCH", `/pages/${p.id}`, { body: { updatedAt: p.updatedAt } })).status, 400);
    assert.equal((await save(p, { status: "published" })).status, 400);
    assert.equal((await save(p, { published: {} })).status, 400);
    assert.equal((await save(p, { updatedAt: "bukan tanggal", title: "x" })).status, 400);
  });
  await test("PATCH halaman tak ada -> 404", async () => {
    const r = await admin("PATCH", `/pages/${MISSING}`, { body: { updatedAt: new Date().toISOString(), title: "Hantu" } });
    assert.equal(r.status, 404);
  });
  await test("ubah slug: berhasil; bentrok dengan halaman lain -> 409; slug dicadangkan -> 400", async () => {
    const a = await mkPage("Halaman Slug A");
    const b = await mkPage("Halaman Slug B");
    const a2 = await saveOk(a, { slug: "slug-baru-a" });
    assert.equal(a2.slug, "slug-baru-a");
    assert.equal(a2.publicPath, "/halaman/slug-baru-a");
    faults.push({ table: "cms_pages", op: "update", error: { code: "23505", message: "dup" } });
    const clash = await save(b, { slug: "slug-baru-a" });
    assert.equal(clash.status, 409);
    assert.equal(clash.json.code, "SLUG_TAKEN");
    assert.equal((await save(b, { slug: "halaman" })).status, 400);
  });
  await test("hanya mengubah slug tidak menggeser draftUpdatedAt (tidak dianggap perubahan isi)", async () => {
    const p = await mkPage("Slug Saja");
    const s = await saveOk(p, { slug: "slug-saja-baru" });
    assert.equal(s.draftUpdatedAt, p.draftUpdatedAt);
  });

  // =================================================================
  await restart();
  console.log("\n4. Validasi blok (keamanan konten)");
  const blocksBad = async (name, blocks, mustInclude) => test(name, async () => {
    const p = await mkPage("Blok Uji");
    const r = await save(p, { blocks });
    assert.equal(r.status, 400, r.text);
    assert.equal(r.json.code, "VALIDATION_ERROR");
    if (mustInclude) assert.ok(r.text.includes(mustInclude), r.text);
    const now = await admin("GET", `/pages/${p.id}`);
    assert.deepEqual(now.json.data.page.draft.blocks, [], "draft tidak boleh berubah saat ditolak");
  });
  await test("keempat tipe blok diterima; kolom yang tidak dikirim dinormalisasi menjadi string kosong", async () => {
    const p = await mkPage("Semua Blok");
    const s = await saveOk(p, {
      blocks: [
        hero({ subtitle: "Sub", buttonLabel: "Lihat", buttonHref: "/profil" }, "b1"),
        richText("<p>Isi <strong>tebal</strong></p>", "b2"),
        image({}, "b3"),
        button({ variant: "secondary", align: "center" }, "b4"),
      ],
    });
    assert.deepEqual(s.draft.blocks.map((b) => b.type), ["hero", "richText", "image", "button"]);
    const h = s.draft.blocks[0].props;
    assert.equal(h.imagePath, "");
    assert.equal(h.imageUrl, null);
    const bt = s.draft.blocks[3].props;
    assert.equal(bt.variant, "secondary");
    assert.equal(bt.align, "center");
    const minimal = await saveOk(s, { blocks: [{ type: "button", props: { id: "m1" } }] });
    assert.deepEqual(minimal.draft.blocks[0].props, { id: "m1", label: "", href: "", variant: "primary", align: "left" });
  });
  await test("blok bergambar mendapat imageUrl yang dibentuk server dari imagePath", async () => {
    const p = await mkPage("Gambar Uji");
    const s = await saveOk(p, { blocks: [image()] });
    const props = s.draft.blocks[0].props;
    assert.equal(props.imagePath, `cms/${uuid(1)}/${uuid(2)}.png`);
    assert.ok(props.imageUrl.includes(`/object/public/news-images/cms/${uuid(1)}/${uuid(2)}.png`), props.imageUrl);
  });
  await test("editor boleh mengirim balik imageUrl hasil respons: diterima tapi DIBUANG; URL dari klien tidak pernah dipercaya", async () => {
    const p = await mkPage("Kirim Balik");
    const first = await saveOk(p, { blocks: [image({}, "i1"), hero({ imagePath: `cms/${uuid(1)}/${uuid(2)}.png` }, "h1")] });
    // meniru editor: kirim balik persis apa yang diterima dari server
    const again = await saveOk(first, { blocks: first.draft.blocks });
    assert.equal(again.draft.blocks[0].props.imagePath, `cms/${uuid(1)}/${uuid(2)}.png`);
    const evil = await saveOk(again, { blocks: [image({ imageUrl: "https://evil.com/x.png" }, "i1")] });
    assert.ok(evil.draft.blocks[0].props.imageUrl.includes("/object/public/news-images/cms/"), evil.draft.blocks[0].props.imageUrl);
    assert.ok(!evil.draft.blocks[0].props.imageUrl.includes("evil.com"));
    assert.ok(!("imageUrl" in db.cms_pages.find((x) => x.id === p.id).draft.blocks[0].props), "imageUrl tidak boleh tersimpan di database");
  });
  await test("teks blok: HTML dibuang dari field teks polos; richText disanitasi (script/onerror/javascript: hilang)", async () => {
    const p = await mkPage("Sanitasi");
    const s = await saveOk(p, {
      blocks: [
        hero({ title: "<b>Judul</b><script>alert(1)</script> Aman", subtitle: "<i>Sub</i>" }, "h1"),
        richText('<p onclick="x()">Halo</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">klik</a>', "t1"),
      ],
    });
    assert.equal(s.draft.blocks[0].props.title, "Judul Aman");
    assert.equal(s.draft.blocks[0].props.subtitle, "Sub");
    const html = s.draft.blocks[1].props.html;
    assert.ok(!/script|onclick|onerror|javascript:/i.test(html), html);
    assert.ok(html.includes("Halo"));
  });
  await blocksBad("tipe blok tidak dikenal ditolak", [{ type: "iframe", props: { id: "x1" } }], "Tipe blok tidak dikenal");
  await blocksBad("prop tidak dikenal ditolak (strict)", [hero({ onClick: "alert(1)" })], "tidak dikenal");
  await blocksBad("field tingkat atas blok asing ditolak", [{ type: "hero", props: { id: "x1", title: "A" }, extra: 1 }], "tidak dikenal");
  await blocksBad("blok tanpa id ditolak", [{ type: "hero", props: { title: "A" } }]);
  await blocksBad("id blok berisi karakter berbahaya ditolak", [{ type: "hero", props: { id: "a b<script>", title: "A" } }]);
  await blocksBad("id blok ganda ditolak", [hero({}, "sama"), button({}, "sama")], "lebih dari sekali");
  await blocksBad("lebih dari 100 blok ditolak", Array.from({ length: 101 }, (_, i) => button({}, `b-${i}`)), "maksimal 100");
  await blocksBad("blocks bukan array ditolak", { type: "hero" });
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "//evil.com", "/\\evil.com", "http://tidak-aman.com", "https://user:pw@baik.com@jahat.com", "ftp://x.com", "/a b", "vbscript:x", "https://", "mailto:", "tel:abc"]) {
    await blocksBad(`tautan berbahaya/tidak valid ditolak: ${bad}`, [button({ href: bad })], "Tautan tombol");
  }
  for (const good of ["/", "/profil", "/halaman/sejarah", "https://contoh.ac.id/x?y=1#z", "mailto:humas@contoh.ac.id", "tel:+6281234567890"]) {
    await test(`tautan aman diterima: ${good}`, async () => {
      const p = await mkPage("Tautan Aman");
      const s = await saveOk(p, { blocks: [button({ href: good })] });
      assert.equal(s.draft.blocks[0].props.href, good);
    });
  }
  for (const badImg of ["https://evil.com/x.png", "http://evil.com/x.png", "/uploads/x.png", `agenda/${uuid(1)}/${uuid(2)}.png`, `covers/${uuid(1)}/${uuid(2)}.jpg`, `cms/${uuid(1)}/${uuid(2)}.svg`, `cms/${uuid(1)}/${uuid(2)}.gif`, `cms/../${uuid(2)}.png`, `cms/${uuid(1)}/../../x.png`, "cms/abc/def.png"]) {
    await blocksBad(`gambar dari sumber selain unggahan CMS ditolak: ${badImg}`, [image({ imagePath: badImg })], "unggahan CMS");
  }
  await test("richText lebih dari 50.000 karakter ditolak; total konten > 500 KB -> 413 CONTENT_TOO_LARGE", async () => {
    const p = await mkPage("Terlalu Besar");
    const huge = await save(p, { blocks: [richText("<p>" + "a".repeat(50001) + "</p>")] });
    assert.equal(huge.status, 400);
    const chunk = "<p>" + "b".repeat(49000) + "</p>";
    const many = await save(p, { blocks: Array.from({ length: 11 }, (_, i) => richText(chunk, `t-${i}`)) });
    assert.equal(many.status, 413, many.text.slice(0, 200));
    assert.equal(many.json.code, "CONTENT_TOO_LARGE");
  });

  // =================================================================
  await restart();
  console.log("\n5. Publish, draft vs terbit, versi, restore");
  await test("publish halaman kosong -> 422 PAGE_NOT_PUBLISHABLE (minimal satu blok)", async () => {
    const p = await mkPage("Kosong");
    const r = await admin("POST", `/pages/${p.id}/publish`, { body: { updatedAt: p.updatedAt } });
    assert.equal(r.status, 422, r.text);
    assert.equal(r.json.code, "PAGE_NOT_PUBLISHABLE");
    assert.equal(r.json.errors[0].field, "blocks");
    assert.equal(db.cms_pages.find((x) => x.id === p.id).status, "draft");
    assert.equal(db.cms_page_versions.length, 0);
  });
  await test("publish dengan kolom wajib kosong -> 422 dengan lokasi blok dan kolom; tidak ada yang terbit", async () => {
    const p = await mkPage("Belum Lengkap");
    const s = await saveOk(p, {
      blocks: [
        hero({ title: "" }, "h1"),
        richText("<p></p>", "t1"),
        image({ alt: "" }, "i1"),
        button({ href: "" }, "b1"),
        hero({ buttonLabel: "Klik" }, "h2"),
      ],
    });
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 422, r.text);
    const found = r.json.errors.map((e) => `${e.blockIndex}:${e.field}`).sort();
    assert.deepEqual(found, ["0:title", "1:html", "2:alt", "3:href", "4:buttonHref"].sort());
    assert.equal(db.cms_pages.find((x) => x.id === s.id).status, "draft");
  });
  await test("publish valid -> 200; terbit = isi draft; versi 1 tersimpan; status & penanda benar", async () => {
    fresh();
    const p = await mkPage("Profil Kampus");
    const s = await saveOk(p, { description: "Tentang kampus", blocks: [hero(), richText("<p>Isi</p>", "t1")] });
    const out = await publishOk(s, "Rilis pertama");
    assert.equal(out.versionNo, 1);
    assert.equal(out.warning, undefined);
    assert.equal(out.page.status, "published");
    assert.equal(out.page.isPublished, true);
    assert.equal(out.page.hasUnpublishedChanges, false);
    assert.ok(out.page.publishedAt);
    assert.deepEqual(out.page.published.blocks.map((b) => b.type), ["hero", "richText"]);
    assert.equal(out.page.published.description, "Tentang kampus");
    assert.equal(db.cms_page_versions.length, 1);
    assert.equal(db.cms_page_versions[0].note, "Rilis pertama");
    assert.equal(db.cms_page_versions[0].created_by, MASTER_ID);
    assert.equal(db.cms_pages[0].published_by, MASTER_ID);
  });
  await test("publish dengan updatedAt kedaluwarsa -> 409 dan tidak terbit", async () => {
    const p = await mkPage("Publish Konflik");
    const s = await saveOk(p, { blocks: [hero()] });
    await saveOk(s, { title: "Diubah admin lain" });
    const r = await admin("POST", `/pages/${p.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 409, r.text);
    assert.equal(db.cms_pages.find((x) => x.id === p.id).status, "draft");
  });
  await test("dua publish bersamaan dengan updatedAt yang sama: tepat satu menang (200) dan satu 409", async () => {
    const p = await mkPage("Balapan Publish");
    const s = await saveOk(p, { blocks: [hero()] });
    const [a, b] = await Promise.all([
      admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } }),
      admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    assert.equal(db.cms_page_versions.filter((v) => v.page_id === s.id).length, 1);
  });
  await test("halaman berubah di antara pembacaan dan penyimpanan (balapan sungguhan) -> 409, tidak terbit", async () => {
    const p = await mkPage("Balapan Tengah");
    const s = await saveOk(p, { blocks: [hero()] });
    hooks.beforeUpdate = () => { db.cms_pages.find((x) => x.id === s.id).updated_at = "2099-01-01T00:00:00.000Z"; };
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    hooks.beforeUpdate = null;
    assert.equal(r.status, 409, r.text);
    assert.equal(db.cms_pages.find((x) => x.id === s.id).status, "draft");
    assert.equal(db.cms_page_versions.filter((v) => v.page_id === s.id).length, 0);
  });
  await test("PENTING: mengedit draft setelah terbit TIDAK mengubah halaman publik sampai publish ulang", async () => {
    const p = await mkPage("Terbit Lalu Edit");
    const s = await saveOk(p, { blocks: [hero({ title: "Judul Lama" })] });
    const out = await publishOk(s);
    const edited = await saveOk(out.page, { blocks: [hero({ title: "Judul Baru (belum terbit)" })] });
    assert.equal(edited.hasUnpublishedChanges, true);
    assert.equal(edited.isPublished, true);
    const live = await pub("GET", `/pages/${p.slug}`);
    assert.equal(live.status, 200);
    assert.equal(live.json.data.page.blocks[0].props.title, "Judul Lama");
    const out2 = await publishOk(edited);
    assert.equal(out2.versionNo, 2);
    assert.equal(out2.page.hasUnpublishedChanges, false);
    const live2 = await pub("GET", `/pages/${p.slug}`);
    assert.equal(live2.json.data.page.blocks[0].props.title, "Judul Baru (belum terbit)");
  });
  await test("endpoint publik: bentuk respons ketat (tanpa draft/id/kolom mentah); draft & tak ada -> 404; slug aneh -> 400", async () => {
    const live = await publishedPage("Halaman Publik", [hero({ title: "Halo Publik" }), image({}, "i1")]);
    const r = await pub("GET", `/pages/${live.slug}`);
    assert.equal(r.status, 200);
    assert.deepEqual(Object.keys(r.json.data.page).sort(), ["blocks", "description", "publishedAt", "slug", "title"]);
    assert.ok(!/draft|created_by|updated_by|"id":"[0-9a-f-]{36}"/.test(JSON.stringify(r.json.data)), "tidak boleh membocorkan data internal");
    assert.ok(r.json.data.page.blocks[1].props.imageUrl.startsWith("https://"));
    const d = await mkPage("Masih Draft");
    assert.equal((await pub("GET", `/pages/${d.slug}`)).status, 404);
    assert.equal((await pub("GET", "/pages/tidak-ada")).status, 404);
    assert.equal((await pub("GET", "/pages/Slug_Aneh!")).status, 400);
  });
  await test("unpublish -> halaman publik 404, isi terbit tetap tersimpan; unpublish ulang idempoten; publish ulang bisa", async () => {
    const live = await publishedPage("Akan Ditarik", [hero({ title: "Isi Tersimpan" })]);
    const r = await admin("POST", `/pages/${live.id}/unpublish`, { body: {} });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.page.status, "draft");
    assert.equal(r.json.data.page.isPublished, false);
    assert.equal(r.json.data.page.published.blocks[0].props.title, "Isi Tersimpan");
    assert.equal((await pub("GET", `/pages/${live.slug}`)).status, 404);
    const again = await admin("POST", `/pages/${live.id}/unpublish`, { body: {} });
    assert.equal(again.status, 200);
    const back = await publishOk(again.json.data.page);
    assert.equal(back.page.status, "published");
    assert.equal((await pub("GET", `/pages/${live.slug}`)).status, 200);
    assert.equal((await admin("POST", `/pages/${MISSING}/unpublish`, { body: {} })).status, 404);
  });
  await test("riwayat versi: daftar terbaru dulu; detail berisi isi; versi tak ada -> 404", async () => {
    const p = await mkPage("Riwayat");
    let cur = await saveOk(p, { blocks: [hero({ title: "V1" })] });
    cur = (await publishOk(cur, "satu")).page;
    cur = await saveOk(cur, { blocks: [hero({ title: "V2" })] });
    cur = (await publishOk(cur, "dua")).page;
    const list = await admin("GET", `/pages/${p.id}/versions`);
    assert.equal(list.status, 200);
    assert.deepEqual(list.json.data.versions.map((v) => [v.versionNo, v.note]), [[2, "dua"], [1, "satu"]]);
    const v1 = await admin("GET", `/pages/${p.id}/versions/1`);
    assert.equal(v1.json.data.version.content.blocks[0].props.title, "V1");
    assert.equal((await admin("GET", `/pages/${p.id}/versions/99`)).status, 404);
    assert.equal((await admin("GET", `/pages/${MISSING}/versions`)).status, 404);
    assert.equal((await admin("GET", `/pages/${p.id}/versions/abc`)).status, 400);
  });
  await test("restore memuat versi lama ke DRAFT saja (tidak live); updatedAt kedaluwarsa -> 409; versi tak ada -> 404", async () => {
    const p = await mkPage("Restore");
    let cur = await saveOk(p, { blocks: [hero({ title: "Awal" })] });
    cur = (await publishOk(cur)).page;
    cur = await saveOk(cur, { blocks: [hero({ title: "Kedua" })] });
    cur = (await publishOk(cur)).page;
    const stale = cur.updatedAt;
    const r = await admin("POST", `/pages/${p.id}/restore`, { body: { updatedAt: cur.updatedAt, versionNo: 1 } });
    assert.equal(r.status, 200, r.text);
    const restored = r.json.data.page;
    assert.equal(restored.draft.blocks[0].props.title, "Awal");
    assert.equal(restored.hasUnpublishedChanges, true);
    assert.equal(restored.published.blocks[0].props.title, "Kedua");
    const live = await pub("GET", `/pages/${p.slug}`);
    assert.equal(live.json.data.page.blocks[0].props.title, "Kedua");
    const conflict = await admin("POST", `/pages/${p.id}/restore`, { body: { updatedAt: stale, versionNo: 2 } });
    assert.equal(conflict.status, 409);
    assert.equal((await admin("POST", `/pages/${p.id}/restore`, { body: { updatedAt: restored.updatedAt, versionNo: 99 } })).status, 404);
  });
  await test("retensi: hanya 30 versi terakhir disimpan per halaman (yang lama dipangkas)", async () => {
    await restart();
    const p = await mkPage("Retensi");
    let cur = await saveOk(p, { blocks: [hero()] });
    for (let i = 0; i < 33; i += 1) cur = (await publishOk(cur)).page;
    const nos = db.cms_page_versions.filter((v) => v.page_id === p.id).map((v) => v.version_no).sort((a, b) => a - b);
    assert.equal(nos.length, 30);
    assert.equal(nos[0], 4);
    assert.equal(nos[nos.length - 1], 33);
  });
  await test("kegagalan simpan riwayat TIDAK membatalkan publish: halaman terbit, versionNo null + peringatan", async () => {
    const p = await mkPage("Riwayat Gagal");
    const s = await saveOk(p, { blocks: [hero({ title: "Tetap Terbit" })] });
    faults.push({ table: "cms_page_versions", op: "insert", error: { code: "XX000", message: "riwayat boom rahasia" } });
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.versionNo, null);
    assert.ok(r.json.data.warning);
    assert.ok(!r.text.includes("rahasia"));
    assert.equal((await pub("GET", `/pages/${p.slug}`)).json.data.page.blocks[0].props.title, "Tetap Terbit");
    assert.ok(logs.some((l) => l.includes("[CMS]")));
  });
  await test("bentrok nomor versi (23505) dicoba ulang dan berhasil", async () => {
    const p = await mkPage("Versi Bentrok");
    const s = await saveOk(p, { blocks: [hero()] });
    faults.push({ table: "cms_page_versions", op: "insert", error: { code: "23505", message: "dup" } });
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.versionNo, 1);
  });
  await test("restore/publish menolak draft/versi yang melanggar aturan blok terbaru -> 422 (bukan 500)", async () => {
    const p = await mkPage("Draft Rusak");
    const s = await saveOk(p, { blocks: [hero()] });
    db.cms_pages.find((x) => x.id === s.id).draft.blocks[0].type = "iframe"; // simulasi data lama/rusak
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 422, r.text);
    assert.equal(r.json.code, "PAGE_DRAFT_INVALID");
  });

  // =================================================================
  await restart();
  console.log("\n6. Unggah gambar halaman");
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#cc0000" } }).png().toBuffer();
  const formWith = (field, buf, name, type) => { const f = new FormData(); f.append(field, new Blob([buf], { type }), name); return f; };
  await test("unggah PNG -> 201; path dibuat server (cms/<pageId>/<uuid>.png); objek tersimpan di Storage; bisa dipakai di blok", async () => {
    const p = await mkPage("Unggah Gambar");
    const r = await admin("POST", `/pages/${p.id}/media`, { form: formWith("image", png, "foto.png", "image/png") });
    assert.equal(r.status, 201, r.text);
    const { imagePath, imageUrl } = r.json.data;
    assert.match(imagePath, new RegExp(`^cms/${p.id}/[0-9a-f-]{36}\\.png$`));
    assert.ok(imageUrl.endsWith(imagePath));
    assert.ok(legacy.objects.has(`news-images/${imagePath}`));
    const s = await saveOk(p, { blocks: [image({ imagePath })] });
    assert.equal(s.draft.blocks[0].props.imagePath, imagePath);
  });
  await test("nama file dari pengguna tidak pernah dipakai di path (nama berbahaya diabaikan)", async () => {
    const p = await mkPage("Nama File");
    const r = await admin("POST", `/pages/${p.id}/media`, { form: formWith("image", png, "../../etc/passwd.png", "image/png") });
    assert.equal(r.status, 201, r.text);
    assert.ok(!r.json.data.imagePath.includes("passwd") && !r.json.data.imagePath.includes(".."));
  });
  await test("unggah ditolak: bukan gambar (415), isi tidak sesuai tipe (4xx), field salah (400), terlalu besar (413), halaman tak ada (404)", async () => {
    const p = await mkPage("Unggah Ditolak");
    const before = legacy.objects.size;
    assert.equal((await admin("POST", `/pages/${p.id}/media`, { form: formWith("image", Buffer.from("halo"), "a.txt", "text/plain") })).status, 415);
    const fake = await admin("POST", `/pages/${p.id}/media`, { form: formWith("image", Buffer.from("bukan png asli"), "a.png", "image/png") });
    assert.ok(fake.status >= 400 && fake.status < 500, String(fake.status));
    assert.equal((await admin("POST", `/pages/${p.id}/media`, { form: formWith("cover", png, "a.png", "image/png") })).status, 400);
    assert.equal((await admin("POST", `/pages/${p.id}/media`, { form: formWith("image", Buffer.alloc(5 * 1024 * 1024 + 16), "besar.png", "image/png") })).status, 413);
    assert.equal((await admin("POST", `/pages/${MISSING}/media`, { form: formWith("image", png, "a.png", "image/png") })).status, 404);
    assert.equal((await admin("POST", `/pages/${p.id}/media`, { body: {} })).status, 400);
    assert.equal(legacy.objects.size, before, "tidak boleh ada objek tersimpan dari unggahan yang ditolak");
  });

  // =================================================================
  await restart();
  console.log("\n7. Menu navigasi dinamis (admin)");
  fresh();
  const mkMenu = async (body) => {
    const r = await admin("POST", "/menu", { body });
    assert.equal(r.status, 201, r.text);
    return r.json.data.item;
  };
  await test("tambah item: href internal & https, urutan otomatis per kelompok saudara, bentuk respons benar", async () => {
    const a = await mkMenu({ label: "Beranda Baru", href: "/" });
    const b = await mkMenu({ label: "Mitra", href: "https://mitra.example.com/x" });
    assert.equal(a.sortOrder, 0);
    assert.equal(b.sortOrder, 1);
    assert.equal(a.isVisible, true);
    assert.equal(a.openNewTab, false);
    assert.equal(a.parentId, null);
    assert.equal(a.page, null);
    assert.ok(!/created_by|page_id|sort_order/.test(JSON.stringify(a)));
  });
  await test("item menu ke halaman CMS: berisi info halaman; halaman tak ada -> 400", async () => {
    const pg = await mkPage("Halaman Menu");
    const it = await mkMenu({ label: "Ke Halaman", pageId: pg.id });
    assert.deepEqual(it.page, { id: pg.id, title: "Halaman Menu", slug: pg.slug, status: "draft" });
    const r = await admin("POST", "/menu", { body: { label: "Hantu", pageId: MISSING } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, "MENU_PAGE_NOT_FOUND");
  });
  await test("input menu tidak valid -> 400 (tautan berbahaya, keduanya pageId+href, induk ganda, induk statis ngawur, label kosong, field asing)", async () => {
    const pg = (await admin("GET", "/pages")).json.data.items[0];
    const cases = [
      { label: "A", href: "javascript:alert(1)" },
      { label: "A", href: "//evil.com" },
      { label: "A", href: "mailto:a@b.co" },
      { label: "A", href: "http://tidak-aman.com" },
      { label: "A", href: "" },
      { label: "A", pageId: pg.id, href: "/x" },
      { label: "A", parentId: MISSING, staticParentId: "profil" },
      { label: "A", staticParentId: "tidak-ada" },
      { label: "", href: "/x" },
      { label: "A", href: "/x", sortOrder: 5 },
      { label: "A", href: "/x", id: MISSING },
    ];
    for (const body of cases) {
      const r = await admin("POST", "/menu", { body });
      assert.equal(r.status, 400, JSON.stringify(body) + " -> " + r.text);
    }
  });
  await test("induk menu tidak ada -> 400; kedalaman maksimal 6 tingkat (tingkat 7 ditolak)", async () => {
    const bad = await admin("POST", "/menu", { body: { label: "Yatim", href: "/x", parentId: MISSING } });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.code, "MENU_PARENT_NOT_FOUND");
    const l1 = await mkMenu({ label: "L1" });
    const l2 = await mkMenu({ label: "L2", parentId: l1.id });
    const l3 = await mkMenu({ label: "L3", parentId: l2.id, href: "/l3" });
    assert.equal(l3.parentId, l2.id);
    let parent = l3;
    for (let level = 4; level <= 6; level += 1) parent = await mkMenu({ label: `L${level}`, parentId: parent.id, href: `/l${level}` });
    const l7 = await admin("POST", "/menu", { body: { label: "L7", parentId: parent.id, href: "/l7" } });
    assert.equal(l7.status, 400, l7.text);
    assert.equal(l7.json.code, "MENU_INVALID_STRUCTURE");
  });
  await test("item di dalam dropdown menu statis (staticParentId) diterima", async () => {
    const it = await mkMenu({ label: "Sejarah", href: "/halaman/sejarah", staticParentId: "profil" });
    assert.equal(it.staticParentId, "profil");
    assert.equal(it.parentId, null);
  });
  await test("ubah item: label, sembunyikan, pindah induk; pageId menggantikan href (dan sebaliknya)", async () => {
    const pg = await mkPage("Tujuan Menu");
    const it = await mkMenu({ label: "Ubah Aku", href: "/lama" });
    const r1 = await admin("PATCH", `/menu/${it.id}`, { body: { label: "Sudah Diubah", isVisible: false, openNewTab: true } });
    assert.equal(r1.status, 200, r1.text);
    assert.equal(r1.json.data.item.label, "Sudah Diubah");
    assert.equal(r1.json.data.item.isVisible, false);
    const r2 = await admin("PATCH", `/menu/${it.id}`, { body: { pageId: pg.id } });
    assert.equal(r2.json.data.item.pageId, pg.id);
    assert.equal(r2.json.data.item.href, null);
    const r3 = await admin("PATCH", `/menu/${it.id}`, { body: { href: "/baru" } });
    assert.equal(r3.json.data.item.href, "/baru");
    assert.equal(r3.json.data.item.pageId, null);
    assert.equal((await admin("PATCH", `/menu/${it.id}`, { body: {} })).status, 400);
    assert.equal((await admin("PATCH", `/menu/${MISSING}`, { body: { label: "X" } })).status, 404);
  });
  await test("siklus ditolak: jadi induk diri sendiri atau induk dari leluhurnya -> 400 MENU_INVALID_STRUCTURE", async () => {
    fresh();
    const a = await mkMenu({ label: "A" });
    const b = await mkMenu({ label: "B", parentId: a.id, href: "/b" });
    const self = await admin("PATCH", `/menu/${a.id}`, { body: { parentId: a.id } });
    assert.equal(self.status, 400, self.text);
    const loop = await admin("PATCH", `/menu/${a.id}`, { body: { parentId: b.id } });
    assert.equal(loop.status, 400, loop.text);
    assert.equal(loop.json.code, "MENU_INVALID_STRUCTURE");
    assert.equal(db.cms_menu_items.find((x) => x.id === a.id).parent_id, null);
  });
  await test("memindah item ke kelompok lain menaruhnya di urutan terakhir kelompok itu", async () => {
    fresh();
    const p1 = await mkMenu({ label: "P1" });
    const c1 = await mkMenu({ label: "C1", parentId: p1.id, href: "/c1" });
    const c2 = await mkMenu({ label: "C2", parentId: p1.id, href: "/c2" });
    const solo = await mkMenu({ label: "Solo", href: "/solo" });
    const moved = await admin("PATCH", `/menu/${solo.id}`, { body: { parentId: p1.id } });
    assert.equal(moved.json.data.item.sortOrder, 2);
    assert.deepEqual([c1.sortOrder, c2.sortOrder], [0, 1]);
  });
  await test("urutan massal: menyimpan urutan & induk baru; hasil akhir tervalidasi sebelum ada yang ditulis", async () => {
    fresh();
    const a = await mkMenu({ label: "A", href: "/a" });
    const b = await mkMenu({ label: "B", href: "/b" });
    const c = await mkMenu({ label: "C", href: "/c" });
    const ok = await admin("PUT", "/menu/order", { body: { items: [
      { id: c.id, parentId: null, staticParentId: null, sortOrder: 0 },
      { id: a.id, parentId: null, staticParentId: null, sortOrder: 1 },
      { id: b.id, parentId: a.id, staticParentId: null, sortOrder: 0 },
    ] } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.data.items.length, 3);
    const row = (id) => db.cms_menu_items.find((x) => x.id === id);
    assert.equal(row(c.id).sort_order, 0);
    assert.equal(row(a.id).sort_order, 1);
    assert.equal(row(b.id).parent_id, a.id);

    const snapshot = JSON.stringify(db.cms_menu_items);
    const cyc = await admin("PUT", "/menu/order", { body: { items: [
      { id: c.id, parentId: null, staticParentId: null, sortOrder: 9 },
      { id: a.id, parentId: b.id, staticParentId: null, sortOrder: 0 },
      { id: b.id, parentId: a.id, staticParentId: null, sortOrder: 0 },
    ] } });
    assert.equal(cyc.status, 400, cyc.text);
    assert.equal(JSON.stringify(db.cms_menu_items), snapshot, "tidak boleh ada perubahan sebagian saat validasi gagal");
    assert.equal((await admin("PUT", "/menu/order", { body: { items: [{ id: MISSING, parentId: null, staticParentId: null, sortOrder: 0 }] } })).status, 400);
    assert.equal((await admin("PUT", "/menu/order", { body: { items: [] } })).status, 400);
    const dup = { id: a.id, parentId: null, staticParentId: null, sortOrder: 0 };
    assert.equal((await admin("PUT", "/menu/order", { body: { items: [dup, dup] } })).status, 400);
  });
  await test("hapus item menu -> 200; hapus lagi -> 404", async () => {
    const it = await mkMenu({ label: "Sementara", href: "/s" });
    assert.equal((await admin("DELETE", `/menu/${it.id}`)).status, 200);
    assert.equal((await admin("DELETE", `/menu/${it.id}`)).status, 404);
    assert.equal((await admin("DELETE", "/menu/bukan-uuid")).status, 400);
  });
  await test("batas jumlah item menu (500) ditegakkan", async () => {
    fresh();
    for (let i = 0; i < 500; i += 1) {
      db.cms_menu_items.push({ id: uuid(1000 + i), label: `Item ${i}`, page_id: null, href: "/x", parent_id: null, static_parent_id: null, sort_order: i, is_visible: true, open_new_tab: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    }
    const r = await admin("POST", "/menu", { body: { label: "Ke-501", href: "/x" } });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, "MENU_LIMIT_REACHED");
  });

  // =================================================================
  await restart();
  console.log("\n8. Menu publik");
  await test("menu publik: hanya item terlihat; halaman belum terbit disembunyikan; induk kosong disembunyikan; menu statis dipisah", async () => {
    fresh();
    const live = await publishedPage("Sejarah Kampus");
    const draft = await mkPage("Masih Draft Menu");
    const A = await mkMenu({ label: "Sejarah", pageId: live.id });
    await mkMenu({ label: "Draft", pageId: draft.id });
    const group = await mkMenu({ label: "Layanan" });
    await mkMenu({ label: "Layanan A", href: "/layanan/a", parentId: group.id, openNewTab: true });
    await mkMenu({ label: "Layanan B (draft)", pageId: draft.id, parentId: group.id });
    await mkMenu({ label: "Kosong" });
    const hiddenParent = await mkMenu({ label: "Tersembunyi" });
    await mkMenu({ label: "Anak Tersembunyi", href: "/x", parentId: hiddenParent.id });
    await admin("PATCH", `/menu/${hiddenParent.id}`, { body: { isVisible: false } });
    await mkMenu({ label: "Sejarah di Profil", pageId: live.id, staticParentId: "profil" });

    const r = await pub("GET", "/menu");
    assert.equal(r.status, 200, r.text);
    const { topLevel, underStatic } = r.json.data;
    assert.deepEqual(topLevel.map((n) => n.label), ["Sejarah", "Layanan"]);
    assert.equal(topLevel[0].href, `/halaman/${live.slug}`);
    assert.equal(topLevel[0].id, A.id);
    assert.deepEqual(topLevel[1].children.map((c) => [c.label, c.href, c.openNewTab]), [["Layanan A", "/layanan/a", true]]);
    assert.equal(topLevel[1].href, null);
    assert.deepEqual(Object.keys(underStatic), ["profil"]);
    assert.equal(underStatic.profil[0].href, `/halaman/${live.slug}`);
    assert.ok(!/created_by|page_id|sort_order|is_visible|parent_id/.test(r.text), "tidak boleh membocorkan kolom mentah");
  });
  await test("menu publik: halaman ditarik (unpublish) -> item ikut hilang dari menu; publish ulang -> muncul lagi", async () => {
    const live = (await admin("GET", "/pages?search=Sejarah Kampus")).json.data.items[0];
    await admin("POST", `/pages/${live.id}/unpublish`, { body: {} });
    const hidden = await pub("GET", "/menu");
    assert.ok(!hidden.json.data.topLevel.some((n) => n.label === "Sejarah"));
    const full = (await admin("GET", `/pages/${live.id}`)).json.data.page;
    await publishOk(full);
    const shown = await pub("GET", "/menu");
    assert.ok(shown.json.data.topLevel.some((n) => n.label === "Sejarah"));
  });
  await test("menu publik kosong -> { managed: false, topLevel: [], underStatic: {} } (bukan error)", async () => {
    fresh();
    const r = await pub("GET", "/menu");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data, { managed: false, topLevel: [], underStatic: {} });
  });

  // =================================================================
  await restart();
  console.log("\n9. Ketahanan & kompatibilitas");
  await test("error database -> 500 umum tanpa membocorkan detail (admin dan publik)", async () => {
    fresh();
    faults.push({ table: "cms_pages", op: "insert", error: { code: "XX000", message: "koneksi ke db-internal rahasia" } });
    const r = await admin("POST", "/pages", { body: { title: "Gagal Simpan" } });
    assert.equal(r.status, 500);
    assert.equal(r.json.code, "DATABASE_ERROR");
    assert.ok(!r.text.includes("rahasia") && !r.text.includes("db-internal"));
    faults.push({ table: "cms_pages", op: "select", error: { code: "XX000", message: "rahasia publik" } });
    const p = await pub("GET", "/pages/apa-saja");
    assert.equal(p.status, 500);
    assert.ok(!p.text.includes("rahasia"));
  });
  await test("respons admin memakai camelCase (tanpa kolom snake_case mentah)", async () => {
    const p = await mkPage("Camel Case");
    const r = await admin("GET", `/pages/${p.id}`);
    assert.ok(!/draft_updated_at|published_at|created_by|updated_by|published_by|created_at|updated_at/.test(r.text));
  });
  await test("route lama tetap terpasang & dilindungi; /api/health tetap 200; /api/pages tanpa slug tidak terbuka", async () => {
    for (const p of ["/api/admin/announcements", "/api/admin/news", "/api/admin/accreditation/study-programs"]) {
      assert.equal((await call("GET", p, { session: null })).status, 401, p);
    }
    assert.equal((await call("GET", "/api/health", { session: null })).status, 200);
    assert.equal((await call("GET", "/api/pages", { session: null })).status, 404);
  });

  // =================================================================
  console.log("\n10. Pembatas laju khusus CMS (diuji pada app mini agar tidak tertutup limiter global)");
  await test("cmsWriteLimiter: 600 perubahan per admin lolos, ke-601 -> 429 TOO_MANY_CMS_WRITES; GET tidak dihitung; admin lain tidak terdampak", async () => {
    const express = require("express");
    const { cmsWriteLimiter } = require("../src/middleware/rateLimiters");
    const mini = express();
    mini.use((req, res, next) => { req.admin = { id: req.get("x-admin") || "admin-a" }; next(); });
    mini.use(cmsWriteLimiter);
    mini.all("/x", (req, res) => res.json({ ok: true }));
    const s = await new Promise((resolve) => { const sv = mini.listen(0, () => resolve(sv)); });
    const url = `http://127.0.0.1:${s.address().port}/x`;
    try {
      for (let i = 0; i < 700; i += 1) assert.equal((await fetch(url)).status, 200); // GET: tidak dihitung
      let last = null;
      for (let i = 0; i < 600; i += 1) { last = await fetch(url, { method: "POST" }); assert.equal(last.status, 200, `request ke-${i + 1}`); }
      const blocked = await fetch(url, { method: "POST" });
      assert.equal(blocked.status, 429);
      assert.equal((await blocked.json()).code, "TOO_MANY_CMS_WRITES");
      assert.equal((await fetch(url, { method: "POST", headers: { "x-admin": "admin-b" } })).status, 200);
      assert.equal((await fetch(url)).status, 200);
    } finally {
      s.closeAllConnections?.();
      s.close();
    }
  });


  // ======================================================================
  console.log("\n11. Komponen v2: layout bersarang, FAQ, galeri, video, keamanan");
  await restart();
  fresh();
  const heading = (over = {}, id = "hd-1") => ({ type: "heading", props: { id, text: "Judul Bagian", ...over } });
  const paragraph = (over = {}, id = "pg-1") => ({ type: "paragraph", props: { id, text: "Isi paragraf", ...over } });
  const faq = (items, id = "faq-1") => ({ type: "faq", props: { id, title: "FAQ", items } });
  const gallery = (items, id = "gal-1") => ({ type: "gallery", props: { id, columns: "3", items } });
  const video = (over = {}, id = "vid-1") => ({ type: "video", props: { id, url: "https://youtu.be/dQw4w9WgXcQ", title: "Video profil", ...over } });
  const twoCols = (left, right, id = "c2-1", over = {}) => ({ type: "twoColumns", props: { id, left, right, ...over } });
  const threeCols = (a, b, c, id = "c3-1") => ({ type: "threeColumns", props: { id, col1: a, col2: b, col3: c } });
  const section = (content, id = "sec-1", over = {}) => ({ type: "section", props: { id, content, ...over } });
  const imgPath = `cms/${uuid(1)}/${uuid(2)}.png`;

  const rejects = async (name, blocks, mustInclude) => test(name, async () => {
    const p = await mkPage("Tolak V2");
    const r = await save(p, { blocks });
    assert.equal(r.status, 400, r.text);
    if (mustInclude) assert.ok(r.text.includes(mustInclude), r.text);
  });

  await test("semua komponen baru diterima; nilai tak dikirim memakai default; layout bersarang tersimpan", async () => {
    const p = await mkPage("Semua V2");
    const s = await saveOk(p, {
      blocks: [
        hero(),
        section([
          heading(),
          twoCols([paragraph()], [{ type: "banner", props: { id: "bn-1", text: "Pendaftaran dibuka" } }]),
          threeCols([{ type: "infoCard", props: { id: "ic-1", title: "Kartu 1" } }], [], []),
          faq([{ question: "Kapan?", answer: "Besok" }]),
          gallery([{ imagePath: imgPath, alt: "Foto" }]),
          video(),
          { type: "spacer", props: { id: "sp-1" } },
          { type: "imageText", props: { id: "it-1", imagePath: imgPath, alt: "x", title: "T" } },
        ], "sec-1", { background: "soft" }),
      ],
    });
    const sec = s.draft.blocks[1];
    assert.equal(sec.props.background, "soft");
    assert.equal(sec.props.paddingY, "md");
    assert.equal(sec.props.content[0].props.level, "h2");
    assert.equal(sec.props.content[1].props.left[0].props.size, "normal");
    assert.equal(sec.props.content[6].props.size, "md");
    assert.equal(sec.props.content[5].props.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    // imageUrl dibentuk server untuk item galeri dan blok di dalam layout
    assert.ok(sec.props.content[4].props.items[0].imageUrl.includes("/object/public/news-images/cms/"));
    assert.ok(sec.props.content[7].props.imageUrl.includes("/object/public/news-images/cms/"));
    // hasil respons boleh dikirim balik apa adanya oleh editor, dan imageUrl tidak tersimpan
    const again = await saveOk(s, { blocks: s.draft.blocks });
    assert.equal(again.draft.blocks[1].props.content.length, 8);
    const stored = JSON.stringify(db.cms_pages.find((x) => x.id === p.id).draft.blocks);
    assert.ok(!stored.includes("imageUrl"), "imageUrl tidak boleh tersimpan");
  });
  await test("blok lama tanpa prop baru (image tanpa size/align) tetap valid", async () => {
    const p = await mkPage("Kompat Lama");
    const s = await saveOk(p, { blocks: [{ type: "image", props: { id: "old", imagePath: imgPath, alt: "a" } }] });
    assert.equal(s.draft.blocks[0].props.size, "full");
    assert.equal(s.draft.blocks[0].props.align, "center");
  });
  await rejects("hero di dalam section ditolak", [section([hero({}, "h2")])]);
  await rejects("section di dalam section ditolak", [section([section([heading()], "in")])]);
  await rejects("kolom di dalam kolom ditolak (kedalaman maksimal 3)", [twoCols([twoCols([heading()], [], "in")], [])]);
  await rejects("section di dalam kolom ditolak", [twoCols([section([heading()], "in")], [])]);
  await rejects("tipe blok tidak dikenal di dalam slot ditolak", [section([{ type: "html", props: { id: "x", html: "<script>alert(1)</script>" } }])]);
  await rejects("field tak dikenal di dalam slot ditolak (tidak ada properti bebas)", [section([heading({ onClick: "x()" })])], "tidak dikenal");
  await rejects("ID ganda antara blok level atas dan blok di dalam layout ditolak", [heading({}, "dup"), section([paragraph({}, "dup")])], "dipakai lebih dari sekali");
  await rejects("ID ganda di dalam dua kolom berbeda ditolak", [twoCols([heading({}, "dup")], [paragraph({}, "dup")])], "dipakai lebih dari sekali");
  await rejects("enum tidak valid ditolak (warna bebas/CSS tidak bisa disisipkan)", [heading({ tone: "red; background:url(x)" })], "Warna judul");
  await rejects("section: background bebas ditolak", [section([heading()], "s", { background: "#ff0000" })], "Latar belakang");
  await rejects("video: bukan YouTube ditolak", [video({ url: "https://evil.com/watch?v=dQw4w9WgXcQ" })], "YouTube");
  await rejects("video: http (bukan https) ditolak", [video({ url: "http://youtu.be/dQw4w9WgXcQ" })], "YouTube");
  await rejects("video: javascript: ditolak", [video({ url: "javascript:alert(1)" })], "YouTube");
  await rejects("video: host mirip YouTube ditolak", [video({ url: "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ" })], "YouTube");
  await rejects("galeri: URL gambar eksternal ditolak", [gallery([{ imagePath: "https://evil.com/x.png", alt: "a" }])], "unggahan CMS");
  await rejects("galeri: lebih dari 24 gambar ditolak", [gallery(Array.from({ length: 25 }, () => ({ imagePath: imgPath, alt: "a" })))], "maksimal 24");
  await rejects("FAQ: lebih dari 30 item ditolak", [faq(Array.from({ length: 31 }, () => ({ question: "q", answer: "a" })))], "maksimal 30");
  await rejects("link berbahaya pada kartu/banner/imageText ditolak", [{ type: "infoCard", props: { id: "ic", title: "x", linkLabel: "a", linkHref: "javascript:alert(1)" } }], "Tautan");
  await rejects("lebih dari 50 blok dalam satu slot ditolak", [section(Array.from({ length: 51 }, (_, i) => heading({}, `h${i}`)))], "maksimal 50");
  await rejects("total blok melebihi 300 (termasuk bersarang) ditolak", Array.from({ length: 7 }, (_, i) => section(Array.from({ length: 50 }, (__, j) => heading({}, `s${i}-${j}`)), `sec${i}`)), "maksimal 300");
  await test("teks HTML/script di paragraf, judul, FAQ, banner dibuang menjadi teks polos; baris baru dipertahankan", async () => {
    const p = await mkPage("XSS V2");
    const s = await saveOk(p, {
      blocks: [
        heading({ text: "<img src=x onerror=alert(1)>Judul<script>alert(1)</script>" }, "a"),
        paragraph({ text: "Baris 1<script>x</script>\n<b>Baris 2</b>\n\n\n\nBaris 3" }, "b"),
        faq([{ question: "<i>Q</i>", answer: "<a href=javascript:alert(1)>klik</a>\nlagi" }], "c"),
        { type: "banner", props: { id: "d", text: "<svg onload=alert(1)>Halo" } },
      ],
    });
    const all = JSON.stringify(s.draft.blocks);
    assert.ok(!/<|onerror|onload|javascript:/i.test(all.replace(/"type"/g, "")), all);
    assert.equal(s.draft.blocks[0].props.text, "Judul");
    assert.equal(s.draft.blocks[1].props.text, "Baris 1\nBaris 2\n\nBaris 3");
  });
  await test("publish: layout kosong, FAQ/galeri kosong, video tanpa judul ditolak dengan nomor bertingkat", async () => {
    const p = await mkPage("Publish V2");
    const s = await saveOk(p, {
      blocks: [
        section([], "s1"),
        section([twoCols([], [], "c1")], "s2"),
        faq([{ question: "Q", answer: "" }], "f1"),
        gallery([{ imagePath: imgPath, alt: "" }], "g1"),
        video({ title: "" }, "v1"),
      ],
    });
    const r = await admin("POST", `/pages/${s.id}/publish`, { body: { updatedAt: s.updatedAt } });
    assert.equal(r.status, 422, r.text);
    assert.equal(r.json.code, "PAGE_NOT_PUBLISHABLE");
    const msgs = r.json.errors.map((e) => e.message).join(" | ");
    assert.ok(msgs.includes("nomor 1:") && msgs.includes("belum berisi komponen"), msgs);
    assert.ok(msgs.includes("nomor 2.1:"), msgs);
    assert.ok(msgs.includes("pertanyaan dan jawaban"), msgs);
    assert.ok(msgs.includes("teks alternatif"), msgs);
    assert.ok(msgs.includes('"title"') || msgs.includes("title"), msgs);
    assert.equal(db.cms_pages.find((x) => x.id === p.id).status, "draft");
  });
  await test("publish halaman lengkap dengan layout bersarang -> publik menerima struktur utuh; draft tidak bocor", async () => {
    const p = await mkPage("Seminar 2027");
    const s = await saveOk(p, {
      blocks: [
        hero(),
        section([twoCols([heading(), paragraph()], [video()]), faq([{ question: "Biaya?", answer: "Gratis" }])]),
      ],
    });
    const pubd = (await publishOk(s)).page;
    const live = await pub("GET", `/pages/${pubd.slug}`);
    assert.equal(live.status, 200, live.text);
    const sec = live.json.data.page.blocks[1];
    assert.equal(sec.props.content[0].props.left[0].type, "heading");
    assert.equal(sec.props.content[0].props.right[0].props.url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
    // ubah draft tanpa publish: publik tetap versi lama
    const s2 = await saveOk(pubd, { blocks: [hero({ title: "DRAFT RAHASIA" })] });
    assert.ok(s2.draft.blocks.length === 1);
    const live2 = await pub("GET", `/pages/${pubd.slug}`);
    assert.ok(!live2.text.includes("DRAFT RAHASIA"));
  });
  await test("admin non-master tetap 403 untuk menyimpan blok baru; tanpa sesi 401", async () => {
    const p = await mkPage("Akses V2");
    const body = { updatedAt: p.updatedAt, blocks: [heading()] };
    assert.equal((await admin("PATCH", `/pages/${p.id}`, { session: pmb, body })).status, 403);
    assert.equal((await admin("PATCH", `/pages/${p.id}`, { session: null, body })).status, 401);
  });


  // ======================================================================
  console.log("\n12. Navbar terkelola penuh: salin menu bawaan, pindah, hapus, posisi, publik");
  await restart();
  fresh();
  const DEFAULTS = [
    { key: "beranda", label: "Beranda", href: "/" },
    {
      key: "profil", label: "Profil", href: "/profil",
      children: [
        { key: "profil.sejarah", label: "Sejarah", href: "/profil/sejarah" },
        { key: "profil.visi", label: "Visi & Misi", href: "/profil/visi-misi" },
        { key: "profil.unit", label: "Unit dan Bagian", children: [{ key: "profil.unit.upt", label: "UPT Komputer", href: "/profil/unit/upt" }] },
      ],
    },
    { key: "pmb", label: "PMB", href: "/pmb" },
  ];
  const sync = (items = DEFAULTS) => admin("POST", "/menu/sync-defaults", { body: { items } });
  const keyOf = (list, key) => list.find((i) => i.builtinKey === key);

  await test("sync: sebelum disalin navbar tidak terkelola; setelah disalin semua item bawaan ada dengan induk & urutan benar", async () => {
    const before = await pub("GET", "/menu");
    assert.equal(before.json.data.managed, false);
    const r = await sync();
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.inserted, 7);
    const list = r.json.data.items;
    assert.equal(keyOf(list, "profil.sejarah").parentId, keyOf(list, "profil").id);
    assert.equal(keyOf(list, "profil.unit.upt").parentId, keyOf(list, "profil.unit").id);
    assert.equal(keyOf(list, "profil.unit").href, null);
    assert.deepEqual(["beranda", "profil", "pmb"].map((k) => keyOf(list, k).sortOrder), [0, 1, 2]);
    assert.equal(keyOf(list, "profil").isBuiltin, true);
    const after = await pub("GET", "/menu");
    assert.equal(after.json.data.managed, true);
    assert.deepEqual(after.json.data.topLevel.map((n) => n.key), ["beranda", "profil", "pmb"]);
    assert.deepEqual(after.json.data.topLevel[1].children.map((n) => n.key), ["profil.sejarah", "profil.visi", "profil.unit"]);
    assert.deepEqual(after.json.data.underStatic, {});
  });
  await test("sync diulang: tidak menggandakan; hasil edit admin (nama) tetap; item yang dihapus dipulihkan", async () => {
    const list = (await admin("GET", "/menu")).json.data.items;
    const sejarah = keyOf(list, "profil.sejarah");
    assert.equal((await admin("PATCH", `/menu/${sejarah.id}`, { body: { label: "Sejarah Kampus" } })).status, 200);
    const visi = keyOf(list, "profil.visi");
    assert.equal((await admin("DELETE", `/menu/${visi.id}`)).status, 200);
    const r = await sync();
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.inserted, 1);
    const now = r.json.data.items;
    assert.equal(now.length, 7);
    assert.equal(keyOf(now, "profil.sejarah").label, "Sejarah Kampus");
    assert.equal(keyOf(now, "profil.visi").parentId, keyOf(now, "profil").id);
  });
  await test("menu bawaan bisa diubah tautannya, disembunyikan, dihapus (anak ikut terhapus), tampil di publik sesuai", async () => {
    let list = (await admin("GET", "/menu")).json.data.items;
    const pmb = keyOf(list, "pmb");
    assert.equal((await admin("PATCH", `/menu/${pmb.id}`, { body: { href: "/penerimaan" } })).status, 200);
    assert.equal((await admin("PATCH", `/menu/${pmb.id}`, { body: { isVisible: false } })).status, 200);
    let pubMenu = (await pub("GET", "/menu")).json.data;
    assert.ok(!pubMenu.topLevel.some((n) => n.key === "pmb"));
    assert.equal((await admin("PATCH", `/menu/${pmb.id}`, { body: { isVisible: true } })).status, 200);
    pubMenu = (await pub("GET", "/menu")).json.data;
    assert.equal(pubMenu.topLevel.find((n) => n.key === "pmb").href, "/penerimaan");
    const unit = keyOf(list, "profil.unit");
    assert.equal((await admin("DELETE", `/menu/${unit.id}`)).status, 200);
    list = (await admin("GET", "/menu")).json.data.items;
    assert.ok(!keyOf(list, "profil.unit.upt"), "anak ikut terhapus");
    assert.ok(keyOf(list, "profil"), "induk tidak ikut terhapus");
  });
  await test("tempatkan halaman baru di bawah Profil, SEBELUM 'Sejarah Kampus' (beforeId); lalu pindah ke Beranda paling akhir", async () => {
    let list = (await admin("GET", "/menu")).json.data.items;
    const profil = keyOf(list, "profil");
    const sejarah = keyOf(list, "profil.sejarah");
    const p = await mkPage("Seminar Nasional");
    const s = await saveOk(p, { blocks: [hero()] });
    const pubd = (await publishOk(s)).page;
    const created = await admin("POST", "/menu", { body: { label: "Seminar", pageId: pubd.id, parentId: profil.id, beforeId: sejarah.id } });
    assert.equal(created.status, 201, created.text);
    list = (await admin("GET", "/menu")).json.data.items;
    const kids = list.filter((i) => i.parentId === profil.id).sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.label);
    assert.deepEqual(kids.slice(0, 2), ["Seminar", "Sejarah Kampus"]);
    const live = (await pub("GET", "/menu")).json.data;
    const live1 = live.topLevel.find((n) => n.key === "profil").children[0];
    assert.equal(live1.label, "Seminar");
    assert.equal(live1.href, `/halaman/${pubd.slug}`);
    // pindah ke anak Beranda, paling akhir (beforeId null)
    const moved = await admin("PATCH", `/menu/${created.json.data.item.id}`, { body: { parentId: keyOf(list, "beranda").id, beforeId: null } });
    assert.equal(moved.status, 200, moved.text);
    assert.equal(moved.json.data.item.parentId, keyOf(list, "beranda").id);
  });
  await test("beforeId yang bukan saudara ditolak 400; staticParentId ditolak setelah navbar terkelola", async () => {
    const list = (await admin("GET", "/menu")).json.data.items;
    const stray = await admin("POST", "/menu", { body: { label: "X", href: "/x", beforeId: keyOf(list, "profil.sejarah").id } }); // tingkat atas, pembanding anak Profil
    assert.equal(stray.status, 400, stray.text);
    const stat = await admin("POST", "/menu", { body: { label: "Y", href: "/y", staticParentId: "profil" } });
    assert.equal(stat.status, 400, stat.text);
    assert.equal(stat.json.code, "MENU_INVALID_STRUCTURE");
  });
  await test("sync validasi: key ganda, tautan berbahaya, kosong, terlalu dalam, tanpa sesi/bukan master", async () => {
    assert.equal((await sync([{ key: "a", label: "A" }, { key: "a", label: "B" }])).status, 400);
    assert.equal((await sync([{ key: "a", label: "A", href: "javascript:alert(1)" }])).status, 400);
    assert.equal((await sync([])).status, 400);
    assert.equal((await sync([{ key: "A_B", label: "x" }])).status, 400);
    assert.equal((await sync([{ key: "a", label: "A", extra: 1 }])).status, 400);
    let deep = { key: "n7", label: "7" };
    for (let i = 6; i >= 1; i -= 1) deep = { key: `n${i}`, label: String(i), children: [deep] };
    assert.equal((await sync([deep])).status, 400);
    assert.equal((await admin("POST", "/menu/sync-defaults", { session: pmb, body: { items: DEFAULTS } })).status, 403);
    assert.equal((await admin("POST", "/menu/sync-defaults", { session: null, body: { items: DEFAULTS } })).status, 401);
  });
  await test("item lama berinduk menu bawaan (staticParentId) dipindah jadi anak item bawaan saat disalin, urut setelah item bawaan", async () => {
    fresh();
    const legacy = await mkMenu({ label: "Kerja Sama", href: "/kerja-sama", staticParentId: "profil" });
    const legacyTop = await mkMenu({ label: "Top Lama", href: "/top-lama" });
    const r = await sync();
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.moved, 1);
    const list = r.json.data.items;
    const moved = list.find((i) => i.id === legacy.id);
    assert.equal(moved.parentId, keyOf(list, "profil").id);
    assert.equal(moved.staticParentId, null);
    assert.ok(moved.sortOrder > keyOf(list, "profil.unit").sortOrder);
    const live = (await pub("GET", "/menu")).json.data;
    assert.deepEqual(live.topLevel.map((n) => n.label), ["Beranda", "Profil", "PMB", "Top Lama"]);
    assert.equal(live.topLevel[1].children.at(-1).label, "Kerja Sama");
  });


  // ======================================================================
  console.log("\n13. Footer website: simpan, validasi, konflik, hak akses, publik");
  await restart();
  fresh();
  const footerOk = () => ({
    about: { text: "Universitas LIA adalah kampus bahasa dan teknologi." },
    social: [
      { platform: "instagram", url: "https://www.instagram.com/universitaslia" },
      { platform: "youtube", url: "https://youtube.com/@universitaslia" },
    ],
    columns: [
      { title: "Universitas", links: [{ label: "Profil", href: "/profil", newTab: false }, { label: "PDDikti", href: "https://pddikti.kemdiktisaintek.go.id", newTab: true }] },
      { title: "Layanan", links: [{ label: "PMB", href: "/pmb", newTab: false }] },
    ],
    contact: {
      title: "Hubungi kami",
      lines: [
        { type: "text", label: "Alamat", value: "Jl. Pengadegan Timur Raya No.3" },
        { type: "email", label: "Email", value: "humas@universitaslia.ac.id" },
        { type: "whatsapp", label: "WhatsApp", value: "0858-8103-6948" },
      ],
    },
    bottom: { copyright: "© Universitas LIA. Seluruh hak cipta dilindungi.", links: [{ label: "Kebijakan Privasi", href: "/kebijakan-privasi", newTab: false }] },
  });
  const getFooter = () => admin("GET", "/footer");
  const putFooter = (config, updatedAt, opts = {}) => admin("PUT", "/footer", { body: { config, ...(updatedAt === undefined ? {} : { updatedAt }) }, ...opts });
  const footerRejects = async (name, mutate, mustInclude) => test(name, async () => {
    const cfg = footerOk();
    mutate(cfg);
    const r = await putFooter(cfg, null);
    assert.equal(r.status, 400, r.text);
    if (mustInclude) assert.ok(r.text.includes(mustInclude), r.text);
  });

  await test("sebelum disimpan: admin melihat config null, publik configured:false", async () => {
    const r = await getFooter();
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.data.config, null);
    const p = await pub("GET", "/footer");
    assert.equal(p.status, 200, p.text);
    assert.deepEqual(p.json.data, { configured: false, config: null });
  });
  let footerVersion;
  await test("simpan pertama kali -> publik langsung menerima; nilai tak dikirim memakai default (newTab false)", async () => {
    const cfg = footerOk();
    delete cfg.columns[1].links[0].newTab;
    const r = await putFooter(cfg, null);
    assert.equal(r.status, 200, r.text);
    footerVersion = r.json.data.updatedAt;
    assert.ok(footerVersion);
    assert.equal(r.json.data.config.columns[1].links[0].newTab, false);
    const p = await pub("GET", "/footer");
    assert.equal(p.json.data.configured, true);
    assert.equal(p.json.data.config.contact.lines.length, 3);
    assert.ok(!p.text.includes("updated_by") && !p.text.includes(MASTER_ID), "tidak membocorkan data admin");
  });
  await test("simpan lagi dengan updatedAt benar -> 200 dan updatedAt berganti; updatedAt basi / kosong -> 409", async () => {
    const stale = footerVersion;
    const cfg = footerOk();
    cfg.about.text = "Teks baru";
    const ok = await putFooter(cfg, stale);
    assert.equal(ok.status, 200, ok.text);
    assert.notEqual(ok.json.data.updatedAt, stale);
    footerVersion = ok.json.data.updatedAt;
    const lagi = await putFooter(cfg, stale);
    assert.equal(lagi.status, 409, lagi.text);
    assert.equal(lagi.json.code, "FOOTER_CONFLICT");
    assert.equal((await putFooter(cfg, null)).status, 409);
    assert.equal((await putFooter(cfg)).status, 409);
    assert.equal((await pub("GET", "/footer")).json.data.config.about.text, "Teks baru");
  });
  await footerRejects("tautan javascript: ditolak", (c) => { c.columns[0].links[0].href = "javascript:alert(1)"; }, "Tautan");
  await footerRejects("tautan data: ditolak", (c) => { c.bottom.links[0].href = "data:text/html,<script>1</script>"; }, "Tautan");
  await footerRejects("ikon sosial menuju domain lain ditolak", (c) => { c.social[0].url = "https://evil.com/instagram.com"; }, "instagram");
  await footerRejects("domain mirip platform ditolak (instagram.com.evil.com)", (c) => { c.social[0].url = "https://instagram.com.evil.com/x"; }, "instagram");
  await footerRejects("sosial http (bukan https) ditolak", (c) => { c.social[0].url = "http://instagram.com/x"; }, "https");
  await footerRejects("platform sosial dobel ditolak", (c) => { c.social.push({ platform: "instagram", url: "https://instagram.com/lain" }); }, "lebih dari sekali");
  await footerRejects("platform tidak dikenal ditolak", (c) => { c.social[0].platform = "myspace"; }, "Platform");
  await footerRejects("lebih dari 4 kolom ditolak", (c) => { c.columns = Array.from({ length: 5 }, (_, i) => ({ title: `K${i}`, links: [] })); }, "maksimal 4");
  await footerRejects("lebih dari 12 tautan per kolom ditolak", (c) => { c.columns[0].links = Array.from({ length: 13 }, (_, i) => ({ label: `L${i}`, href: "/x" })); }, "maksimal 12");
  await footerRejects("judul kolom kosong ditolak", (c) => { c.columns[0].title = "   "; }, "wajib diisi");
  await footerRejects("email kontak tidak valid ditolak", (c) => { c.contact.lines[1].value = "bukan-email"; }, "email");
  await footerRejects("nomor telepon berisi huruf ditolak", (c) => { c.contact.lines[2].value = "0858-ABCD"; }, "telepon");
  await footerRejects("jenis kontak tidak dikenal ditolak", (c) => { c.contact.lines[0].type = "html"; }, "Jenis kontak");
  await footerRejects("field tak dikenal ditolak (mis. html bebas)", (c) => { c.about.html = "<script>alert(1)</script>"; }, "tidak dikenal");
  await footerRejects("field tak dikenal di level atas ditolak", (c) => { c.customCss = "body{display:none}"; }, "tidak dikenal");
  await footerRejects("teks about melebihi 400 karakter ditolak", (c) => { c.about.text = "a".repeat(401); }, "maksimal 400");
  await test("HTML/script di semua teks footer dibuang menjadi teks polos", async () => {
    const cfg = footerOk();
    cfg.about.text = "<img src=x onerror=alert(1)>Halo<script>alert(1)</script>";
    cfg.columns[0].title = "<b>Judul</b>";
    cfg.columns[0].links[0].label = "<svg onload=alert(1)>Profil";
    cfg.contact.lines[0].value = "Jl. <i>Mawar</i> 1";
    cfg.bottom.copyright = "© <script>x</script>LIA";
    const r = await putFooter(cfg, footerVersion);
    assert.equal(r.status, 200, r.text);
    const all = JSON.stringify(r.json.data.config);
    assert.ok(!/<|onerror|onload/i.test(all), all);
    assert.equal(r.json.data.config.about.text, "Halo");
    assert.equal(r.json.data.config.columns[0].title, "Judul");
    footerVersion = r.json.data.updatedAt;
  });
  await test("kolom boleh tanpa tautan; footer minimal (semua kosong) diterima", async () => {
    const minimal = { about: {}, social: [], columns: [], contact: {}, bottom: {} };
    const r = await putFooter(minimal, footerVersion);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.data.config.social, []);
    assert.equal(r.json.data.config.about.text, "");
    footerVersion = r.json.data.updatedAt;
  });
  await test("hanya admin utama: role lain 403, tanpa sesi 401, tanpa CSRF 403 (tulis)", async () => {
    assert.equal((await admin("GET", "/footer", { session: pmb })).status, 403);
    assert.equal((await putFooter(footerOk(), footerVersion, { session: pmb })).status, 403);
    assert.equal((await admin("DELETE", "/footer", { session: pmb })).status, 403);
    assert.equal((await admin("GET", "/footer", { session: null })).status, 401);
    assert.equal((await putFooter(footerOk(), footerVersion, { session: null })).status, 401);
    const noCsrf = await putFooter(footerOk(), footerVersion, { noCsrf: true });
    assert.equal(noCsrf.status, 403, noCsrf.text);
  });
  await test("reset ke bawaan: baris dihapus, publik configured:false, admin config null", async () => {
    const r = await admin("DELETE", "/footer");
    assert.equal(r.status, 200, r.text);
    assert.equal(db.cms_footer_settings.length, 0);
    assert.deepEqual((await pub("GET", "/footer")).json.data, { configured: false, config: null });
    assert.equal((await getFooter()).json.data.config, null);
  });
  await test("setelah reset, simpan baru tidak butuh updatedAt; kegagalan database tidak membocorkan detail", async () => {
    assert.equal((await putFooter(footerOk(), null)).status, 200);
    faults.push({ table: "cms_footer_settings", op: "select", error: { code: "XX000", message: "koneksi db-internal rahasia" } });
    const r = await getFooter();
    assert.equal(r.status, 500, r.text);
    assert.ok(!r.text.includes("rahasia"), r.text);
  });

  server.closeAllConnections?.();
  server.close();
  console.log(`\nTotal: ${passed + failed} pengujian — ${passed} lulus, ${failed} gagal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("Test crash:", e); process.exit(1); });
