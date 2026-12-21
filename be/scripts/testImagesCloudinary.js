// Pengujian OFFLINE: semua unggahan GAMBAR masuk Cloudinary (bukan Supabase Storage).
// Supabase dan Cloudinary diganti versi palsu di memori: tanpa jaringan dan tanpa kredensial asli.
//
//   node scripts/testImagesCloudinary.js
process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-role-key";
process.env.JWT_SECRET = "test-secret-".padEnd(48, "x");
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.DOTENV_CONFIG_PATH = "/tmp/tidak-ada.env";
process.env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
process.env.CLOUDINARY_API_KEY = "KEY-PALSU";
process.env.CLOUDINARY_API_SECRET = "SECRET-PALSU";
require("./lib/legacyBearerShim");

const assert = require("node:assert/strict");
const path = require("node:path");
const sharp = require("sharp");
const { createFakeSupabase } = require("./lib/fakeSupabase");
const { createFakeCloudinary } = require("./lib/fakeCloudinary");

const sb = createFakeSupabase({ strictTables: true });
const cl = createFakeCloudinary();
const supabasePath = sb.install();
const cloudinaryPath = cl.install();
const { db, legacy } = sb;

const loadFreshApp = () => {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(__dirname, "..", "src")) && key !== supabasePath && key !== cloudinaryPath) delete require.cache[key];
  }
  delete require.cache[require.resolve("../app")];
  return require("../app");
};

let passed = 0, failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  OK    ${name}`); }
  catch (e) { failed += 1; console.log(`  GAGAL ${name}\n        ${String(e.stack || e.message).split("\n").slice(0, 5).join("\n        ")}`); }
};

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PID = /^universitas-lia\/images\/news\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
let server, base, token;

const call = async (method, url, { body, form } = {}) => {
  const headers = { Authorization: `Bearer ${token}` };
  let payload;
  if (form) payload = form; else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(`${base}${url}`, { method, headers, body: payload });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  return { status: res.status, json, text };
};
const form = (bytes, field = "cover") => { const f = new FormData(); f.append(field, new Blob([bytes], { type: "image/jpeg" }), "foto-asli.jpg"); return f; };

(async () => {
  server = loadFreshApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  token = require("../src/utils/token").signAdminToken({ id: ADMIN_ID });
  const jpeg = await sharp({ create: { width: 20, height: 10, channels: 3, background: "#cc3300" } }).jpeg().toBuffer();
  db.admins = [{ id: ADMIN_ID, name: "Admin", email: "a@x.id", role: "admin_utama", is_active: true, last_login_at: null, created_at: "2026-01-01T00:00:00Z" }];

  const mk = async () => (await call("POST", "/api/admin/news", { body: { title: "Berita Uji", contentHtml: "<p>Isi berita uji untuk cover.</p>", status: "published" } })).json.data.news;
  const row = (id) => db.news.find((r) => r.id === id);

  await test("PUT cover berita -> Cloudinary (bukan Supabase), URL res.cloudinary.com", async () => {
    const n = await mk();
    const r = await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    assert.equal(r.status, 200, r.text);
    assert.match(row(n.id).cover_image_path, PID);
    assert.match(r.json.data.news.coverImageUrl, /^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/upload\//);
    assert.ok(cl.state.assets.has(row(n.id).cover_image_path));
    assert.equal(legacy.objects.size, 0, "tidak ada upload ke Supabase Storage");
    const o = cl.state.uploads.at(-1);
    assert.equal(o.resource_type, "image"); assert.equal(o.overwrite, false); assert.ok(!String(o.public_id).includes("foto-asli"));
  });

  await test("ganti cover: aset Cloudinary lama dihapus, baru ada", async () => {
    const n = await mk();
    await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    const oldId = row(n.id).cover_image_path;
    await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    const newId = row(n.id).cover_image_path;
    assert.notEqual(oldId, newId); assert.ok(!cl.state.assets.has(oldId)); assert.ok(cl.state.assets.has(newId));
  });

  await test("hapus cover & hapus berita: aset Cloudinary ikut terhapus", async () => {
    const n = await mk();
    await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    const id = row(n.id).cover_image_path;
    assert.equal((await call("DELETE", `/api/admin/news/${n.id}/cover`)).status, 200);
    assert.ok(!cl.state.assets.has(id));
    const m = await mk();
    await call("PUT", `/api/admin/news/${m.id}/cover`, { form: form(jpeg) });
    const id2 = row(m.id).cover_image_path;
    assert.equal((await call("DELETE", `/api/admin/news/${m.id}`)).status, 200);
    assert.ok(!cl.state.assets.has(id2));
  });

  await test("cover LAMA (path Supabase) tetap tampil dan saat diganti diunggah ke Cloudinary", async () => {
    const n = await mk();
    const legacyPath = `covers/${n.id}/11111111-1111-4111-8111-111111111111.jpg`;
    row(n.id).cover_image_path = legacyPath; legacy.objects.set(`news-images/${legacyPath}`, 10);
    const d = await call("GET", `/api/admin/news/${n.id}`);
    assert.match(d.json.data.news.coverImageUrl, /supabase\.co\/storage\/v1\/object\/public\/news-images\//);
    const r = await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    assert.equal(r.status, 200, r.text);
    assert.match(row(n.id).cover_image_path, PID);
    assert.ok(!legacy.objects.has(`news-images/${legacyPath}`), "file lama Supabase dibersihkan");
  });

  await test("Cloudinary belum dikonfigurasi -> 503, tidak ada fallback ke Supabase", async () => {
    const n = await mk();
    cl.state.configured = false;
    const r = await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    cl.state.configured = true;
    assert.equal(r.status, 503, r.text);
    assert.equal(legacy.objects.size, 0);
  });

  await test("upload Cloudinary gagal -> 502 STORAGE_ERROR, DB tidak berubah", async () => {
    const n = await mk();
    cl.state.failUpload = Object.assign(new Error("Authorization: SECRET-PALSU"), { http_code: 500 });
    const r = await call("PUT", `/api/admin/news/${n.id}/cover`, { form: form(jpeg) });
    assert.equal(r.status, 502, r.text); assert.equal(r.json.code, "STORAGE_ERROR");
    assert.ok(!r.text.includes("SECRET-PALSU"));
    assert.equal(row(n.id).cover_image_path ?? null, null);
  });

  await new Promise((r) => server.close(r));
  console.log(`\nHasil: ${passed} lulus, ${failed} gagal`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("GAGAL tak terduga:", e); process.exit(1); });
