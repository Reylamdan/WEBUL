// SMOKE TEST CMS terhadap server + database SUNGGUHAN (gunakan project STAGING).
//
// Berbeda dengan scripts/testCmsPages.js (database palsu di memori), skrip ini memanggil API yang
// berjalan dan memakai database yang ditunjuk .env server. Dengan begitu batasan asli database
// (UNIQUE, CHECK, FOREIGN KEY, cascade, presisi timestamp) ikut teruji.
//
// Cara pakai (PowerShell), server backend HARUS sedang jalan dan .env-nya menunjuk ke STAGING:
//
//   $env:SMOKE_EMAIL = "email-admin-utama-staging"
//   $env:SMOKE_PASSWORD = "password-nya"
//   npm run smoke:cms
//
// Variabel opsional:
//   API_URL        alamat backend (default http://localhost:5000)
//   SMOKE_ORIGIN   origin frontend yang terdaftar di FRONTEND_URL server (default http://localhost:3000)
//   SMOKE_UPLOAD   "1" untuk ikut menguji unggah gambar (meninggalkan 1 file kecil di Storage, path dicetak)
//   SMOKE_OTHER_EMAIL / SMOKE_OTHER_PASSWORD   akun admin BUKAN admin_utama untuk uji penolakan 403
//   SMOKE_ALLOW_REMOTE  "1" bila API_URL bukan localhost (hati-hati: jangan arahkan ke produksi)
//
// Data uji diberi awalan "[SMOKE]" dan dihapus di akhir (halaman dihapus -> versi dan item menu
// yang menaut ikut terhapus oleh cascade database). Kredensial tidak pernah dicetak.
const assert = require("node:assert/strict");

const API_URL = (process.env.API_URL || "http://localhost:5000").replace(/\/+$/, "");
const ORIGIN = process.env.SMOKE_ORIGIN || "http://localhost:3000";
const EMAIL = process.env.SMOKE_EMAIL || "";
const PASSWORD = process.env.SMOKE_PASSWORD || "";
const DO_UPLOAD = process.env.SMOKE_UPLOAD === "1";

if (!EMAIL || !PASSWORD) {
  console.error("Isi dulu SMOKE_EMAIL dan SMOKE_PASSWORD (lihat komentar di bagian atas file ini).");
  process.exit(2);
}
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_URL);
if (!isLocal && process.env.SMOKE_ALLOW_REMOTE !== "1") {
  console.error(`API_URL (${API_URL}) bukan localhost. Skrip ini menulis data uji; set SMOKE_ALLOW_REMOTE=1 bila Anda yakin itu STAGING.`);
  process.exit(2);
}

const runId = Date.now().toString(36);
const created = { pages: [], menu: [] };
let passed = 0;
let failed = 0;

const step = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`  OK    ${name}`);
    return true;
  } catch (error) {
    failed += 1;
    console.log(`  GAGAL ${name}\n        ${String(error.message).split("\n").slice(0, 6).join("\n        ")}`);
    return false;
  }
};

const cookieFrom = (res) => {
  const set = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return set.map((c) => c.split(";")[0]).join("; ");
};

const request = async (method, url, { session, body, form } = {}) => {
  const headers = { Origin: ORIGIN };
  if (session) {
    headers.Cookie = session.cookie;
    headers["X-CSRF-Token"] = session.csrf;
  }
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(API_URL + url, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  return { status: res.status, json, text, res };
};

const login = async (email, password) => {
  const r = await request("POST", "/api/auth/login", { body: { email, password } });
  assert.equal(r.status, 200, `login gagal (HTTP ${r.status}): ${r.json && r.json.message}`);
  return { cookie: cookieFrom(r.res), csrf: r.json.data.csrfToken, admin: r.json.data.admin };
};

(async () => {
  console.log(`Smoke test CMS -> ${API_URL}  (data uji berawalan "[SMOKE]", id proses ${runId})\n`);

  let S = null;
  const admin = (m, u, o) => request(m, `/api/admin/cms${u}`, { session: S, ...o });
  const pub = (m, u) => request(m, `/api${u}`);

  const hero = (title, id = "hero-1") => ({ type: "hero", props: { id, title } });
  const text = (html, id = "txt-1") => ({ type: "richText", props: { id, html } });
  const btn = (over = {}, id = "btn-1") => ({ type: "button", props: { id, label: "Daftar", href: "/pmb", ...over } });

  try {
    console.log("1. Masuk");
    const ok = await step("login admin berhasil (cookie sesi + token CSRF diterima)", async () => {
      S = await login(EMAIL, PASSWORD);
      assert.ok(S.cookie && S.csrf);
      const role = S.admin && S.admin.role;
      assert.ok(!role || role === "admin_utama", `akun ini berperan "${role}", bukan admin_utama; fitur CMS khusus admin_utama`);
    });
    if (!ok) throw new Error("login gagal, pengujian dihentikan");

    console.log("\n2. Halaman: buat, keunikan slug, kunci optimistik");
    let page = null;
    await step("buat halaman -> 201, slug otomatis, status draft", async () => {
      const r = await admin("POST", "/pages", { body: { title: `[SMOKE] Halaman Uji ${runId}` } });
      assert.equal(r.status, 201, r.text);
      page = r.json.data.page;
      created.pages.push(page.id);
      assert.equal(page.status, "draft");
      assert.match(page.slug, /^smoke-halaman-uji-/);
    });
    if (!page) throw new Error("halaman uji tidak terbentuk, pengujian dihentikan");

    await step("slug eksplisit yang sudah dipakai -> 409 SLUG_TAKEN (UNIQUE database asli)", async () => {
      const r = await admin("POST", "/pages", { body: { title: `[SMOKE] Kembar ${runId}`, slug: page.slug } });
      if (r.status === 201) created.pages.push(r.json.data.page.id);
      assert.equal(r.status, 409, r.text);
      assert.equal(r.json.code, "SLUG_TAKEN");
    });
    await step("judul sama tanpa slug -> slug otomatis diberi sufiks -2", async () => {
      const r = await admin("POST", "/pages", { body: { title: `[SMOKE] Halaman Uji ${runId}` } });
      assert.equal(r.status, 201, r.text);
      created.pages.push(r.json.data.page.id);
      assert.equal(r.json.data.page.slug, `${page.slug}-2`);
    });
    await step("simpan draft (hero + teks + tombol) -> 200; updatedAt berubah", async () => {
      const r = await admin("PATCH", `/pages/${page.id}`, {
        body: { updatedAt: page.updatedAt, description: "Uji smoke", blocks: [hero("Judul Versi 1"), text("<p>Isi <strong>satu</strong></p>"), btn()] },
      });
      assert.equal(r.status, 200, r.text);
      assert.notEqual(r.json.data.page.updatedAt, page.updatedAt);
      page = { ...page, ...r.json.data.page, _first: page.updatedAt };
    });
    await step("simpan dengan updatedAt lama -> 409 PAGE_CONFLICT (presisi timestamp database asli)", async () => {
      const r = await admin("PATCH", `/pages/${page.id}`, { body: { updatedAt: page._first, title: "[SMOKE] Basi" } });
      assert.equal(r.status, 409, r.text);
      assert.equal(r.json.code, "PAGE_CONFLICT");
    });
    await step("tautan berbahaya ditolak -> 400 (javascript:)", async () => {
      const r = await admin("PATCH", `/pages/${page.id}`, { body: { updatedAt: page.updatedAt, blocks: [btn({ href: "javascript:alert(1)" })] } });
      assert.equal(r.status, 400, r.text);
    });
    await step("daftar halaman: pencarian judul + hitungan total + halaman di luar jangkauan kosong", async () => {
      const r = await admin("GET", `/pages?search=${encodeURIComponent(`[SMOKE] Halaman Uji ${runId}`)}`);
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.data.pagination.total, 2);
      const far = await admin("GET", "/pages?page=9999&limit=5");
      assert.equal(far.status, 200, far.text);
      assert.deepEqual(far.json.data.items, []);
    });

    console.log("\n3. Publish, draft vs terbit, riwayat, restore, unpublish");
    await step("publish -> 200, versionNo 1, halaman publik 200 berisi Versi 1", async () => {
      const r = await admin("POST", `/pages/${page.id}/publish`, { body: { updatedAt: page.updatedAt, note: "smoke 1" } });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.data.versionNo, 1);
      assert.equal(r.json.data.warning, undefined);
      page = { ...page, ...r.json.data.page };
      const live = await pub("GET", `/pages/${page.slug}`);
      assert.equal(live.status, 200, live.text);
      assert.equal(live.json.data.page.blocks[0].props.title, "Judul Versi 1");
    });
    await step("edit draft setelah terbit: halaman publik TETAP versi lama; hasUnpublishedChanges = true", async () => {
      const r = await admin("PATCH", `/pages/${page.id}`, { body: { updatedAt: page.updatedAt, blocks: [hero("Judul Versi 2"), btn()] } });
      assert.equal(r.status, 200, r.text);
      page = { ...page, ...r.json.data.page };
      assert.equal(page.hasUnpublishedChanges, true);
      const live = await pub("GET", `/pages/${page.slug}`);
      assert.equal(live.json.data.page.blocks[0].props.title, "Judul Versi 1");
    });
    await step("publish ulang -> versionNo 2; halaman publik berubah ke Versi 2", async () => {
      const r = await admin("POST", `/pages/${page.id}/publish`, { body: { updatedAt: page.updatedAt, note: "smoke 2" } });
      assert.equal(r.status, 200, r.text);
      assert.equal(r.json.data.versionNo, 2);
      page = { ...page, ...r.json.data.page };
      const live = await pub("GET", `/pages/${page.slug}`);
      assert.equal(live.json.data.page.blocks[0].props.title, "Judul Versi 2");
    });
    await step("riwayat: 2 versi (terbaru dulu); restore versi 1 -> masuk DRAFT, publik tetap Versi 2", async () => {
      const list = await admin("GET", `/pages/${page.id}/versions`);
      assert.equal(list.status, 200, list.text);
      assert.deepEqual(list.json.data.versions.map((v) => v.versionNo), [2, 1]);
      const r = await admin("POST", `/pages/${page.id}/restore`, { body: { updatedAt: page.updatedAt, versionNo: 1 } });
      assert.equal(r.status, 200, r.text);
      page = { ...page, ...r.json.data.page };
      assert.equal(page.draft.blocks[0].props.title, "Judul Versi 1");
      const live = await pub("GET", `/pages/${page.slug}`);
      assert.equal(live.json.data.page.blocks[0].props.title, "Judul Versi 2");
    });

    console.log("\n4. Menu dinamis");
    let item = null;
    await step("tambah item menu ke halaman + di dalam dropdown statis 'profil' -> 201", async () => {
      const r = await admin("POST", "/menu", { body: { label: `[SMOKE] Menu ${runId}`, pageId: page.id, staticParentId: "profil" } });
      assert.equal(r.status, 201, r.text);
      item = r.json.data.item;
      created.menu.push(item.id);
      assert.equal(item.page.slug, page.slug);
    });
    await step("menu publik memuat item di underStatic.profil dengan href /halaman/<slug>", async () => {
      const r = await pub("GET", "/menu");
      assert.equal(r.status, 200, r.text);
      const found = (r.json.data.underStatic.profil || []).find((n) => n.id === item.id);
      assert.ok(found, "item tidak muncul di menu publik");
      assert.equal(found.href, `/halaman/${page.slug}`);
    });
    await step("induk + anak + urutan massal; tingkat ke-4 ditolak 400", async () => {
      const parent = await admin("POST", "/menu", { body: { label: `[SMOKE] Induk ${runId}` } });
      assert.equal(parent.status, 201, parent.text);
      created.menu.push(parent.json.data.item.id);
      const child = await admin("POST", "/menu", { body: { label: `[SMOKE] Anak ${runId}`, href: "/smoke-anak", parentId: parent.json.data.item.id } });
      assert.equal(child.status, 201, child.text);
      created.menu.push(child.json.data.item.id);
      const reorder = await admin("PUT", "/menu/order", { body: { items: [
        { id: parent.json.data.item.id, parentId: null, staticParentId: null, sortOrder: 50 },
        { id: child.json.data.item.id, parentId: parent.json.data.item.id, staticParentId: null, sortOrder: 0 },
      ] } });
      assert.equal(reorder.status, 200, reorder.text);
      const l2 = await admin("POST", "/menu", { body: { label: `[SMOKE] L2 ${runId}`, parentId: child.json.data.item.id } });
      assert.equal(l2.status, 201, l2.text);
      created.menu.push(l2.json.data.item.id);
      const l3 = await admin("POST", "/menu", { body: { label: `[SMOKE] L3 ${runId}`, href: "/smoke-l3", parentId: l2.json.data.item.id } });
      assert.equal(l3.status, 400, l3.text);
      assert.equal(l3.json.code, "MENU_INVALID_STRUCTURE");
    });
    await step("unpublish -> halaman publik 404 dan item menu ikut hilang dari menu publik", async () => {
      const r = await admin("POST", `/pages/${page.id}/unpublish`, { body: {} });
      assert.equal(r.status, 200, r.text);
      assert.equal((await pub("GET", `/pages/${page.slug}`)).status, 404);
      const menu = await pub("GET", "/menu");
      assert.ok(!(menu.json.data.underStatic.profil || []).some((n) => n.id === item.id));
    });

    if (DO_UPLOAD) {
      console.log("\n5. Unggah gambar (SMOKE_UPLOAD=1)");
      await step("unggah PNG kecil -> 201, path cms/<pageId>/<uuid>.png, dan diterima blok gambar", async () => {
        // PNG 1x1 piksel valid (merah)
        const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
        const form = new FormData();
        form.append("image", new Blob([png], { type: "image/png" }), "smoke.png");
        const r = await admin("POST", `/pages/${page.id}/media`, { form });
        assert.equal(r.status, 201, r.text);
        assert.match(r.json.data.imagePath, new RegExp(`^cms/${page.id}/[0-9a-f-]{36}\\.png$`));
        console.log(`        (file uji tertinggal di Storage: ${r.json.data.imagePath} -> hapus manual bila perlu)`);
        const cur = (await admin("GET", `/pages/${page.id}`)).json.data.page;
        const save = await admin("PATCH", `/pages/${page.id}`, {
          body: { updatedAt: cur.updatedAt, blocks: [{ type: "image", props: { id: "img-1", imagePath: r.json.data.imagePath, alt: "uji smoke" } }] },
        });
        assert.equal(save.status, 200, save.text);
        assert.ok(save.json.data.page.draft.blocks[0].props.imageUrl);
      });
    }

    if (process.env.SMOKE_OTHER_EMAIL && process.env.SMOKE_OTHER_PASSWORD) {
      console.log("\n6. Akun bukan admin_utama");
      await step("admin biasa ditolak 403 di endpoint CMS (otorisasi backend)", async () => {
        const other = await login(process.env.SMOKE_OTHER_EMAIL, process.env.SMOKE_OTHER_PASSWORD);
        for (const [m, u, body] of [["GET", "/pages"], ["POST", "/pages", { title: "[SMOKE] Peretas" }], ["GET", "/menu"]]) {
          const r = await request(m, `/api/admin/cms${u}`, { session: other, body });
          assert.equal(r.status, 403, `${m} ${u} -> ${r.status}`);
        }
      });
    }
  } catch (error) {
    failed += 1;
    console.log(`\n  BERHENTI: ${error.message}`);
  } finally {
    console.log("\nBersih-bersih data uji");
    if (S) {
      for (const id of created.menu.reverse()) await request("DELETE", `/api/admin/cms/menu/${id}`, { session: S }).catch(() => {});
      for (const id of created.pages) {
        const r = await request("DELETE", `/api/admin/cms/pages/${id}`, { session: S }).catch(() => ({ status: 0 }));
        if (r.status !== 200 && r.status !== 404) {
          failed += 1;
          console.log(`  GAGAL menghapus halaman uji ${id} (HTTP ${r.status}); hapus manual: judul berawalan "[SMOKE]"`);
        }
      }
      await step("data uji terhapus: tidak ada lagi halaman/menu berawalan [SMOKE]", async () => {
        const pages = await request("GET", `/api/admin/cms/pages?search=${encodeURIComponent("[SMOKE]")}`, { session: S });
        assert.equal(pages.json.data.pagination.total, 0, "masih ada halaman [SMOKE]");
        const menu = await request("GET", "/api/admin/cms/menu", { session: S });
        assert.ok(!menu.json.data.items.some((i) => i.label.startsWith("[SMOKE]")), "masih ada menu [SMOKE]");
      });
    }
    console.log(`\nTotal: ${passed + failed} langkah — ${passed} lulus, ${failed} gagal`);
    process.exit(failed ? 1 : 0);
  }
})();
