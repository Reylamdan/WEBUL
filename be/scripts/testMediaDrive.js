// Pengujian OFFLINE: gambar & video masuk Google Drive dan disajikan lewat /api/media.
//   node scripts/testMediaDrive.js
process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-role-key";
process.env.JWT_SECRET = "test-secret-".padEnd(48, "x");
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.BACKEND_PUBLIC_URL = "http://localhost:5000";
process.env.DOTENV_CONFIG_PATH = "/tmp/tidak-ada.env";
require("./lib/legacyBearerShim");

const assert = require("node:assert/strict");
const sharp = require("sharp");
const { createFakeSupabase } = require("./lib/fakeSupabase");
const { createFakeDrive } = require("./lib/fakeDrive");

const sb = createFakeSupabase({ strictTables: true, tables: ["admins", "news", "media_videos", "drive_cleanup_queue"] });
const fd = createFakeDrive();
sb.install();
fd.api.getFileMetadata = async (id) => {
  const f = fd.state.files.get(id);
  if (!f) throw Object.assign(new Error("404"), { status: 404 });
  return { id, mimeType: f.mimeType, size: String(f.buffer.length), trashed: f.trashed, appProperties: f.appProperties };
};
fd.install();
const app = require("../app");
const { db } = sb;

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let base, token, passed = 0, failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  OK    ${name}`); }
  catch (e) { failed += 1; console.log(`  GAGAL ${name}\n        ${String(e.stack).split("\n").slice(0, 6).join("\n        ")}`); }
};
const call = async (method, url, { body, form, headers = {} } = {}) => {
  const h = { Authorization: `Bearer ${token}`, ...headers };
  if (body) h["Content-Type"] = "application/json";
  const res = await fetch(`${base}${url}`, { method, headers: h, body: form || (body && JSON.stringify(body)) });
  const bytes = Buffer.from(await res.arrayBuffer());
  let json = null; try { json = JSON.parse(bytes.toString()); } catch { /* biner */ }
  return { status: res.status, json, bytes, headers: res.headers };
};
const form = (field, bytes, type, name) => { const f = new FormData(); f.append(field, new Blob([bytes], { type }), name); return f; };
const local = (url) => new URL(url).pathname;

// MP4 minimal: ftyp + moov(mvhd)
const box = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length + 8, 0); h.write(type, 4); return Buffer.concat([h, data]); };
const mp4 = (seconds) => { const m = Buffer.alloc(100); m.writeUInt32BE(1000, 12); m.writeUInt32BE(seconds * 1000, 16); return Buffer.concat([box("ftyp", Buffer.from("isom0000")), box("moov", box("mvhd", m))]); };

(async () => {
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  token = require("../src/utils/token").signAdminToken({ id: ADMIN_ID });
  db.admins = [{ id: ADMIN_ID, name: "Admin", email: "a@x.id", role: "admin_utama", is_active: true, last_login_at: null, created_at: "2026-01-01T00:00:00Z" }];
  const jpeg = await sharp({ create: { width: 20, height: 10, channels: 3, background: "#cc3300" } }).jpeg().toBuffer();
  const news = (await call("POST", "/api/admin/news", { body: { title: "Berita Uji", contentHtml: "<p>Isi berita uji untuk cover.</p>", status: "published" } })).json.data.news;
  const row = () => db.news.find((r) => r.id === news.id);
  const cover = () => call("PUT", `/api/admin/news/${news.id}/cover`, { form: form("cover", jpeg, "image/jpeg", "foto.jpg") });

  let url, firstId;
  await test("upload cover -> Drive, path gdrive/, URL /api/media", async () => {
    const r = await cover();
    assert.equal(r.status, 200, r.bytes.toString());
    assert.match(row().cover_image_path, new RegExp(`^gdrive/news/${news.id}/drv_`));
    url = r.json.data.news.coverImageUrl;
    assert.match(url, /^http:\/\/localhost:5000\/api\/media\/drv_/);
    firstId = url.split("/").pop();
  });
  await test("gambar bisa dibuka publik tanpa login, boleh dipakai lintas origin", async () => {
    const r = await fetch(`${base}${local(url)}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/jpeg");
    assert.equal(r.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.ok((await r.arrayBuffer()).byteLength > 0);
  });
  await test("ganti cover: file lama dibuang dari Drive dan tidak bisa dibuka lagi", async () => {
    assert.equal((await cover()).status, 200);
    assert.ok(fd.state.files.get(firstId).trashed);
    assert.equal((await call("GET", `/api/media/${firstId}`)).status, 404);
  });
  await test("hapus cover: DB null, file dibuang", async () => {
    const id = row().cover_image_path.split("/").pop();
    assert.equal((await call("DELETE", `/api/admin/news/${news.id}/cover`)).status, 200);
    assert.equal(row().cover_image_path, null);
    assert.ok(fd.state.files.get(id).trashed);
  });
  await test("hapus gagal di Drive -> masuk antrean pembersihan", async () => {
    await cover(); fd.state.failRemove = true;
    assert.equal((await call("DELETE", `/api/admin/news/${news.id}/cover`)).status, 200);
    fd.state.failRemove = false;
    assert.equal(db.drive_cleanup_queue.length, 1);
  });
  await test("DOKUMEN tidak bisa dibuka lewat /api/media", async () => {
    const doc = await fd.api.uploadFile({ name: "rahasia.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF"), parentId: "p", appProperties: { category: "lpmArchive" } });
    assert.equal((await call("GET", `/api/media/${doc.id}`)).status, 404);
  });
  await test("Drive belum dikonfigurasi -> 503", async () => {
    fd.state.configured = false;
    assert.equal((await cover()).status, 503);
    fd.state.configured = true;
  });

  const video = (method, buffer) => call(method, `/api/admin/videos/news/${news.id}`, { form: form("video", buffer, "video/mp4", "v.mp4") });
  let videoUrl;
  await test("upload video -> Drive, durasi terbaca, thumbnail null", async () => {
    const r = await video("POST", mp4(12));
    assert.equal(r.status, 201, r.bytes.toString());
    assert.equal(r.json.data.video.duration, 12);
    assert.equal(r.json.data.video.thumbnailUrl, null);
    videoUrl = r.json.data.video.secureUrl;
    assert.match(videoUrl, /\/api\/media\/drv_/);
  });
  await test("video bisa di-seek (Range -> 206)", async () => {
    const r = await call("GET", local(videoUrl), { headers: { Range: "bytes=0-7" } });
    assert.equal(r.status, 206);
    assert.equal(r.bytes.length, 8);
    assert.match(r.headers.get("content-range"), /^bytes 0-7\//);
  });
  await test("video lebih dari 10 menit ditolak sebelum diunggah", async () => {
    const before = fd.state.uploads;
    const r = await video("PUT", mp4(700));
    assert.equal(r.status, 400, r.bytes.toString());
    assert.equal(r.json.code, "VIDEO_DURATION_EXCEEDED");
    assert.equal(fd.state.uploads, before);
  });
  await test("ganti lalu hapus video: file lama ikut dibuang", async () => {
    const first = videoUrl.split("/").pop();
    const r = await video("PUT", mp4(5));
    assert.equal(r.status, 200, r.bytes.toString());
    assert.ok(fd.state.files.get(first).trashed);
    const second = r.json.data.video.secureUrl.split("/").pop();
    assert.equal((await call("DELETE", `/api/admin/videos/news/${news.id}`)).status, 200);
    assert.ok(fd.state.files.get(second).trashed);
  });

  await test("path gambar CMS hasil upload Drive diterima validator; URL luar ditolak", async () => {
    const storage = require("../src/utils/coverStorage");
    const page = "11111111-1111-4111-8111-111111111111";
    const p = await storage.uploadCoverObject(storage.buildCmsImagePath(page), jpeg, "image/jpeg");
    assert.match(p, new RegExp(`^gdrive/cms/${page}/drv_`));
    const { IMAGE_PATH } = require("../src/config/cmsBlocks");
    assert.ok(IMAGE_PATH.test(p));
    for (const bad of ["https://evil.com/x.png", `gdrive/news/${page}/drv_abc`, `gdrive/cms/${page}/../x`]) assert.ok(!IMAGE_PATH.test(bad), bad);
    assert.match(storage.getCoverPublicUrl(p), /\/api\/media\/drv_/);
  });
  await test("gambar lama (Supabase) tetap punya URL", async () => {
    const { getCoverPublicUrl } = require("../src/utils/coverStorage");
    assert.match(getCoverPublicUrl("covers/a/b.jpg"), /covers\/a\/b\.jpg$/);
  });

  server.close();
  console.log(`\nHasil: ${passed} lulus, ${failed} gagal`);
  process.exit(failed ? 1 : 0);
})();
