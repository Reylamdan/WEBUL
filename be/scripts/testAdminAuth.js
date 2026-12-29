// Pengujian OFFLINE autentikasi admin: cookie HttpOnly, sesi yang bisa dicabut, CSRF, CORS, RBAC,
// dan pengelolaan password oleh admin_utama. Supabase diganti versi palsu di memori.
//
//   node scripts/testAdminAuth.js   (atau: npm run test:admin-auth)

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-role-key";
process.env.JWT_SECRET = "test-secret-".padEnd(48, "x");
process.env.FRONTEND_URL = "http://localhost:3000";
process.env.DOTENV_CONFIG_PATH = "/tmp/tidak-ada.env";

const assert = require("node:assert/strict");
const path = require("node:path");
const bcrypt = require("bcrypt");

const { createFakeSupabase } = require("./lib/fakeSupabase");
const sb = createFakeSupabase();
const supabasePath = sb.install();
const { db } = sb;

const logs = [];
const origLog = console.log;
for (const k of ["error", "info", "warn"]) console[k] = (...a) => logs.push(a.join(" "));

const loadFreshApp = () => {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(__dirname, "..", "src")) && key !== supabasePath) delete require.cache[key];
  }
  delete require.cache[require.resolve("../app")];
  return require("../app");
};

const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";   // admin_utama
const U2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";  // admin_utama kedua (sederajat)
const P = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";   // admin_pmb
const INACTIVE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OLD_PW = "Sandi-Lama#2026x";

let passed = 0, failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; origLog(`  OK    ${name}`); }
  catch (e) { failed += 1; origLog(`  GAGAL ${name}\n        ${String(e.message).split("\n").slice(0, 4).join("\n        ")}`); }
};

(async () => {
  const hash = await bcrypt.hash(OLD_PW, 4);
  const mk = (id, name, email, role, extra = {}) => ({
    id, name, email, role, password_hash: hash, is_active: true, last_login_at: null,
    created_at: new Date().toISOString(), session_version: 0, password_changed_at: null, ...extra,
  });
  db.admins = [
    mk(U, "Utama Satu", "utama1@example.com", "admin_utama"),
    mk(U2, "Utama Dua", "utama2@example.com", "admin_utama"),
    mk(P, "Staf PMB", "stafpmb@example.com", "admin_pmb"),
    mk(INACTIVE, "Nonaktif", "off@example.com", "admin_pmb", { is_active: false }),
  ];
  db.admin_sessions = [];

  const app = loadFreshApp();
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const ORIGIN = "http://localhost:3000";

  // Klien mirip browser: menyimpan cookie dari Set-Cookie, membawa CSRF token dari body login/me.
  const client = () => {
    const c = { cookie: null, csrf: null, last: null };
    c.call = async (method, url, { body, headers = {}, csrf = true, origin = ORIGIN, noCookie = false } = {}) => {
      const h = {};
      if (body !== undefined) h["Content-Type"] = "application/json";
      if (c.cookie && !noCookie) h.Cookie = c.cookie;
      if (csrf && c.csrf) h["X-CSRF-Token"] = c.csrf;
      if (origin) h.Origin = origin;
      Object.assign(h, headers);
      const res = await fetch(base + url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      const setCookie = res.headers.getSetCookie();
      for (const sc of setCookie) {
        const [pair] = sc.split(";");
        const [n, ...v] = pair.split("=");
        c.cookie = v.join("") ? `${n}=${v.join("=")}` : null;
      }
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch { /* */ }
      c.last = { status: res.status, json, text, setCookie, headers: res.headers };
      return c.last;
    };
    c.login = async (email, password = OLD_PW) => {
      const r = await c.call("POST", "/api/auth/login", { body: { email, password }, csrf: false });
      if (r.status === 200) c.csrf = r.json.data.csrfToken;
      return r;
    };
    return c;
  };

  const SESS = (id) => db.admin_sessions.filter((s) => s.admin_id === id);
  const active = (id) => SESS(id).filter((s) => !s.revoked_at);

  console.log("1. Login & cookie");
  await test("login berhasil: cookie HttpOnly + SameSite, token TIDAK ada di body", async () => {
    const c = client(); const r = await c.login("utama1@example.com");
    assert.equal(r.status, 200);
    const sc = r.setCookie[0];
    assert.match(sc, /HttpOnly/i); assert.match(sc, /SameSite=Lax/i); assert.match(sc, /Path=\//); assert.match(sc, /Max-Age=\d+/);
    assert.ok(!r.text.includes(c.cookie.split("=")[1]), "JWT bocor di body");
    assert.equal(r.json.data.token, undefined);
    assert.equal(r.headers.get("cache-control"), "no-store");
  });
  await test("login password salah / email tak dikenal / akun nonaktif -> 401 pesan sama", async () => {
    const c = client();
    const a = await c.login("utama1@example.com", "salah-salah-1A!");
    const b = await c.login("tidak@ada.com");
    const d = await c.login("off@example.com");
    for (const r of [a, b, d]) { assert.equal(r.status, 401); assert.equal(r.json.code, "INVALID_CREDENTIALS"); assert.equal(r.setCookie.length, 0); }
  });
  await test("input login tidak valid -> 400 (Zod)", async () => {
    const c = client();
    assert.equal((await c.call("POST", "/api/auth/login", { body: { email: "bukan-email", password: "x" }, csrf: false })).status, 400);
  });
  await test("/auth/me memakai cookie; tanpa cookie 401; header Bearer diabaikan", async () => {
    const c = client(); await c.login("utama1@example.com");
    const ok = await c.call("GET", "/api/auth/me");
    assert.equal(ok.status, 200); assert.equal(ok.json.data.admin.email, "utama1@example.com");
    assert.equal(ok.json.data.admin.password_hash, undefined);
    assert.equal((await c.call("GET", "/api/auth/me", { noCookie: true })).status, 401);
    const raw = c.cookie.split("=")[1];
    assert.equal((await c.call("GET", "/api/auth/me", { noCookie: true, headers: { Authorization: `Bearer ${raw}` } })).status, 401);
  });

  console.log("2. Logout & pencabutan sesi");
  await test("logout mencabut sesi di server; cookie lama tidak bisa dipakai lagi", async () => {
    const c = client(); await c.login("utama1@example.com");
    const stolen = c.cookie, csrf = c.csrf;
    const out = await c.call("POST", "/api/auth/logout");
    assert.equal(out.status, 200);
    assert.ok(out.setCookie[0].match(/Expires=Thu, 01 Jan 1970|Max-Age=0/i));
    const replay = await fetch(`${base}/api/auth/me`, { headers: { Cookie: stolen } });
    assert.equal(replay.status, 401); assert.equal((await replay.json()).code, "SESSION_REVOKED");
    const replayPost = await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { Cookie: stolen, "X-CSRF-Token": csrf, Origin: ORIGIN } });
    assert.equal(replayPost.status, 401);
  });
  await test("akun dinonaktifkan: sesi lama langsung ditolak", async () => {
    const c = client(); await c.login("stafpmb@example.com");
    assert.equal((await c.call("GET", "/api/auth/me")).status, 200);
    db.admins.find((a) => a.id === P).is_active = false;
    assert.equal((await c.call("GET", "/api/auth/me")).status, 401);
    db.admins.find((a) => a.id === P).is_active = true;
  });
  await test("sesi kedaluwarsa di database ditolak walau JWT belum habis", async () => {
    const c = client(); await c.login("stafpmb@example.com");
    SESS(P).at(-1).expires_at = new Date(Date.now() - 1000).toISOString();
    assert.equal((await c.call("GET", "/api/auth/me")).status, 401);
  });
  await test("cookie JWT palsu / algoritma none / sid tak dikenal ditolak", async () => {
    const jwt = require("jsonwebtoken"); const env = require("../src/config/env");
    const mkTok = (payload, secret = process.env.JWT_SECRET, opts = {}) => jwt.sign(payload, secret, { algorithm: "HS256", issuer: "universitas-lia-api", subject: U, expiresIn: "1h", ...opts });
    const tries = [
      "abc.def.ghi",
      mkTok({ role: "admin" }),                                              // tanpa sid
      mkTok({ role: "admin", sid: "11111111-1111-4111-8111-111111111111" }), // sid tak ada di DB
      mkTok({ role: "admin", sid: "11111111-1111-4111-8111-111111111111" }, "secret-lain-".padEnd(48, "y")),
      jwt.sign({ role: "admin", sid: "x" }, "", { algorithm: "none", subject: U, issuer: "universitas-lia-api" }),
    ];
    for (const t of tries) {
      const r = await fetch(`${base}/api/auth/me`, { headers: { Cookie: `${env.session.cookieName}=${t}` } });
      assert.equal(r.status, 401);
    }
  });

  console.log("3. CSRF & CORS");
  await test("POST tanpa X-CSRF-Token -> 403; token salah -> 403; origin asing -> 403", async () => {
    const c = client(); await c.login("utama1@example.com");
    assert.equal((await c.call("POST", "/api/auth/logout", { csrf: false })).json.code, "CSRF_TOKEN_INVALID");
    assert.equal((await c.call("POST", "/api/auth/logout", { headers: { "X-CSRF-Token": "salah" } })).status, 403);
    assert.equal((await c.call("POST", "/api/auth/logout", { origin: "https://evil.example" })).json.code, "CSRF_ORIGIN_REJECTED");
    assert.equal((await c.call("POST", "/api/auth/logout", { origin: "null" })).status, 403);
    assert.equal(active(U).length >= 1, true, "sesi tidak boleh tercabut oleh request CSRF");
  });
  await test("CSRF token sesi A tidak berlaku untuk sesi B", async () => {
    const a = client(), b = client(); await a.login("utama1@example.com"); await b.login("utama1@example.com");
    assert.notEqual(a.csrf, b.csrf);
    assert.equal((await a.call("POST", "/api/auth/logout", { headers: { "X-CSRF-Token": b.csrf } })).status, 403);
  });
  await test("GET tidak butuh CSRF token", async () => {
    const c = client(); await c.login("utama1@example.com"); c.csrf = null;
    assert.equal((await c.call("GET", "/api/auth/me")).status, 200);
  });
  await test("CORS: origin terdaftar mendapat credentials; origin asing tidak mendapat header CORS", async () => {
    const ok = await fetch(`${base}/api/health`, { headers: { Origin: ORIGIN } });
    assert.equal(ok.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal(ok.headers.get("access-control-allow-credentials"), "true");
    const bad = await fetch(`${base}/api/health`, { headers: { Origin: "https://evil.example" } });
    assert.equal(bad.headers.get("access-control-allow-origin"), null);
    const pre = await fetch(`${base}/api/auth/logout`, { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-csrf-token,content-type" } });
    assert.match(pre.headers.get("access-control-allow-headers") || "", /x-csrf-token/i);
    const preBad = await fetch(`${base}/api/auth/logout`, { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } });
    assert.equal(preBad.headers.get("access-control-allow-origin"), null);
  });

  console.log("4. RBAC endpoint pengelolaan password");
  await test("tanpa login -> 401; admin biasa -> 403 di SEMUA endpoint", async () => {
    const anon = client();
    assert.equal((await anon.call("GET", "/api/admin/admin-accounts")).status, 401);
    const c = client(); await c.login("stafpmb@example.com");
    const body = { newPassword: "Baru-Sekali#2026", confirmPassword: "Baru-Sekali#2026" };
    for (const [m, u, b] of [
      ["GET", "/api/admin/admin-accounts"],
      ["PUT", `/api/admin/admin-accounts/${U2}/password`, body],
      ["POST", `/api/admin/admin-accounts/${U2}/temporary-password`, {}],
      ["PUT", "/api/admin/admin-accounts/me/password", { currentPassword: OLD_PW, ...body }],
    ]) { const r = await c.call(m, u, { body: b }); assert.equal(r.status, 403, `${m} ${u} -> ${r.status}`); }
    assert.ok(db.admins.every((a) => a.password_hash === hash), "hash tidak boleh berubah");
  });
  await test("daftar akun tidak memuat password_hash dan menandai siapa yang boleh dikelola", async () => {
    const c = client(); await c.login("utama1@example.com");
    const r = await c.call("GET", "/api/admin/admin-accounts");
    assert.equal(r.status, 200); assert.ok(!/password_hash|\$2[aby]\$/.test(r.text));
    const byId = Object.fromEntries(r.json.data.accounts.map((a) => [a.id, a]));
    assert.equal(byId[P].canManagePassword, true); assert.equal(byId[U2].canManagePassword, false); assert.equal(byId[U].isSelf, true);
  });

  console.log("5. Admin utama mengubah password admin lain");
  await test("set manual: password lemah / konfirmasi beda / field asing -> 400", async () => {
    const c = client(); await c.login("utama1@example.com");
    const put = (b) => c.call("PUT", `/api/admin/admin-accounts/${P}/password`, { body: b });
    assert.equal((await put({ newPassword: "pendek1A!", confirmPassword: "pendek1A!" })).status, 400);
    assert.equal((await put({ newPassword: "tanpasimbolatauangkaA", confirmPassword: "tanpasimbolatauangkaA" })).status, 400);
    assert.equal((await put({ newPassword: "Baru-Sekali#2026", confirmPassword: "Beda-Sekali#2026" })).status, 400);
    assert.equal((await put({ newPassword: "stafpmb-Sandi#2026!", confirmPassword: "stafpmb-Sandi#2026!" })).status, 400, "memuat bagian email");
    assert.equal((await put({ newPassword: "Baru-Sekali#2026", confirmPassword: "Baru-Sekali#2026", role: "admin_utama" })).status, 400);
    assert.equal(db.admins.find((a) => a.id === P).password_hash, hash);
  });
  await test("set manual berhasil: hash bcrypt baru, sesi target dicabut, lama ditolak, baru bisa login", async () => {
    const target = client(); await target.login("stafpmb@example.com");
    const other = client(); await other.login("stafpmb@example.com");
    assert.equal(active(P).length >= 2, true);
    const c = client(); await c.login("utama1@example.com");
    const NEW = "Baru-Sekali#2026";
    const r = await c.call("PUT", `/api/admin/admin-accounts/${P}/password`, { body: { newPassword: NEW, confirmPassword: NEW } });
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.text.includes(NEW));
    const row = db.admins.find((a) => a.id === P);
    assert.match(row.password_hash, /^\$2[aby]\$12\$/); assert.notEqual(row.password_hash, NEW);
    assert.equal(row.password_changed_by, U); assert.equal(row.session_version, 1);
    assert.equal(active(P).length, 0);
    assert.equal((await target.call("GET", "/api/auth/me")).status, 401, "sesi lama");
    assert.equal((await client().login("stafpmb@example.com", OLD_PW)).status, 401, "password lama");
    assert.equal((await client().login("stafpmb@example.com", NEW)).status, 200, "password baru");
    assert.equal((await c.call("GET", "/api/auth/me")).status, 200, "sesi admin utama tidak ikut tercabut");
    db.admins.find((a) => a.id === P).password_hash = hash; db.admins.find((a) => a.id === P).session_version = 0;
  });
  await test("sesi lama tetap ditolak lewat session_version walau baris sesi tidak ikut dicabut", async () => {
    const target = client(); await target.login("stafpmb@example.com");
    db.admins.find((a) => a.id === P).session_version += 1;       // simulasi: pencabutan baris gagal
    assert.equal((await target.call("GET", "/api/auth/me")).json.code, "SESSION_REVOKED");
    db.admins.find((a) => a.id === P).session_version = 0;
  });
  await test("password sementara: tampil sekali, kuat, hanya hash tersimpan, login berfungsi, tidak di log", async () => {
    const target = client(); await target.login("stafpmb@example.com");
    const c = client(); await c.login("utama1@example.com");
    logs.length = 0;
    const r = await c.call("POST", `/api/admin/admin-accounts/${P}/temporary-password`, { body: {} });
    assert.equal(r.status, 200); assert.equal(r.headers.get("cache-control"), "no-store");
    const tmp = r.json.data.temporaryPassword;
    assert.equal(tmp.length, 16); assert.match(tmp, /[a-z]/); assert.match(tmp, /[A-Z]/); assert.match(tmp, /\d/); assert.match(tmp, /[^A-Za-z0-9]/);
    const row = db.admins.find((a) => a.id === P);
    assert.ok(await bcrypt.compare(tmp, row.password_hash));
    assert.ok(!JSON.stringify(db).includes(tmp), "plaintext ada di database");
    assert.ok(!logs.join("\n").includes(tmp), "plaintext ada di log");
    assert.equal((await target.call("GET", "/api/auth/me")).status, 401);
    assert.equal((await client().login("stafpmb@example.com", OLD_PW)).status, 401);
    assert.equal((await client().login("stafpmb@example.com", tmp)).status, 200);
    // tidak ada endpoint untuk membaca ulang
    const again = await c.call("GET", "/api/admin/admin-accounts");
    assert.ok(!again.text.includes(tmp));
    assert.equal((await c.call("GET", `/api/admin/admin-accounts/${P}/temporary-password`)).status, 404);
    // dua pembuatan menghasilkan password berbeda
    const r2 = await c.call("POST", `/api/admin/admin-accounts/${P}/temporary-password`, { body: {} });
    assert.notEqual(r2.json.data.temporaryPassword, tmp);
    row.password_hash = hash; row.session_version = 0;
  });
  await test("aturan role: tidak bisa ke diri sendiri lewat endpoint ini, tidak ke admin_utama lain, 404 untuk id tak ada, 400 id rusak", async () => {
    const c = client(); await c.login("utama1@example.com");
    const body = { newPassword: "Baru-Sekali#2026", confirmPassword: "Baru-Sekali#2026" };
    assert.equal((await c.call("PUT", `/api/admin/admin-accounts/${U}/password`, { body })).json.code, "SELF_RESET_FORBIDDEN");
    assert.equal((await c.call("POST", `/api/admin/admin-accounts/${U}/temporary-password`, { body: {} })).json.code, "SELF_RESET_FORBIDDEN");
    assert.equal((await c.call("PUT", `/api/admin/admin-accounts/${U2}/password`, { body })).json.code, "FORBIDDEN_TARGET_ROLE");
    assert.equal((await c.call("POST", `/api/admin/admin-accounts/${U2}/temporary-password`, { body: {} })).status, 403);
    assert.equal((await c.call("PUT", "/api/admin/admin-accounts/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee/password", { body })).status, 404);
    assert.equal((await c.call("PUT", "/api/admin/admin-accounts/bukan-uuid/password", { body })).status, 400);
    assert.equal(db.admins.find((a) => a.id === U2).password_hash, hash);
  });
  await test("endpoint ubah password tanpa CSRF token ditolak dan tidak mengubah hash", async () => {
    const c = client(); await c.login("utama1@example.com");
    const body = { newPassword: "Baru-Sekali#2026", confirmPassword: "Baru-Sekali#2026" };
    assert.equal((await c.call("PUT", `/api/admin/admin-accounts/${P}/password`, { body, csrf: false })).status, 403);
    assert.equal((await c.call("PUT", `/api/admin/admin-accounts/${P}/password`, { body, origin: "https://evil.example" })).status, 403);
    assert.equal(db.admins.find((a) => a.id === P).password_hash, hash);
  });

  console.log("6. Admin utama mengubah password sendiri");
  await test("wajib password lama: salah -> 400 & tidak berubah; kosong/konfirmasi beda/sama dengan lama -> 400", async () => {
    const c = client(); await c.login("utama1@example.com");
    const put = (b) => c.call("PUT", "/api/admin/admin-accounts/me/password", { body: b });
    const NEW = "Sandi-Baru#2027y";
    assert.equal((await put({ currentPassword: "Salah-Banget#1", newPassword: NEW, confirmPassword: NEW })).json.code, "INVALID_CURRENT_PASSWORD");
    assert.equal((await put({ newPassword: NEW, confirmPassword: NEW })).status, 400);
    assert.equal((await put({ currentPassword: OLD_PW, newPassword: NEW, confirmPassword: "lain" })).status, 400);
    assert.equal((await put({ currentPassword: OLD_PW, newPassword: OLD_PW, confirmPassword: OLD_PW })).json.code, "PASSWORD_UNCHANGED");
    assert.equal((await put({ currentPassword: OLD_PW, newPassword: "lemah", confirmPassword: "lemah" })).status, 400);
    assert.equal(db.admins.find((a) => a.id === U).password_hash, hash);
    assert.equal((await c.call("GET", "/api/auth/me")).status, 200, "sesi tetap hidup bila gagal");
  });
  await test("berhasil: hash diganti, SEMUA sesi (termasuk sesi ini) dicabut, cookie dihapus, login ulang dengan password baru", async () => {
    const c = client(); await c.login("utama1@example.com");
    const second = client(); await second.login("utama1@example.com");
    const NEW = "Sandi-Baru#2027y";
    const r = await c.call("PUT", "/api/admin/admin-accounts/me/password", { body: { currentPassword: OLD_PW, newPassword: NEW, confirmPassword: NEW } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.data.reauthRequired, true);
    assert.ok(r.setCookie[0].match(/Expires=Thu, 01 Jan 1970|Max-Age=0/i));
    const row = db.admins.find((a) => a.id === U);
    assert.notEqual(row.password_hash, hash); assert.ok(await bcrypt.compare(NEW, row.password_hash));
    assert.equal(active(U).length, 0);
    assert.equal((await second.call("GET", "/api/auth/me")).status, 401);
    assert.equal((await client().login("utama1@example.com", OLD_PW)).status, 401);
    assert.equal((await client().login("utama1@example.com", NEW)).status, 200);
    row.password_hash = hash; row.session_version = 0;
  });
  await test("percobaan password lama salah dibatasi (rate limit) setelah 5 kali", async () => {
    const c = client(); await c.login("utama1@example.com");
    let last;
    for (let i = 0; i < 7; i++) last = await c.call("PUT", "/api/admin/admin-accounts/me/password", { body: { currentPassword: "Salah-Banget#1", newPassword: "Sandi-Baru#2027y", confirmPassword: "Sandi-Baru#2027y" } });
    assert.equal(last.status, 429);
  });

  console.log("6b. Kelola akun admin (tambah, edit, nonaktifkan, hapus, pilih halaman)");
  const BASE = "/api/admin/admin-accounts";
  const boss = client();
  db.admins.find((a) => a.id === U).password_hash = hash;
  assert.equal((await boss.login("utama1@example.com")).status, 200);
  let newId = null;
  const NEW_PW = "Kuat-Sekali#2026z";

  await test("tambah admin dengan pilihan halaman; akses hanya halaman itu", async () => {
    const r = await boss.call("POST", BASE, { body: { name: "Staf Baru", email: "Baru@Example.com", pages: ["beranda", "profil-halaman"], newPassword: NEW_PW, confirmPassword: NEW_PW } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.data.account.email, "baru@example.com");
    assert.equal(r.json.data.temporaryPassword, undefined);
    assert.ok(!/password_hash|\$2[aby]\$/.test(r.text));
    newId = r.json.data.account.id;
    const c = client(); const login = await c.login("baru@example.com", NEW_PW);
    assert.deepEqual(login.json.data.admin.pages, ["beranda", "profil-halaman"]);
    assert.deepEqual(login.json.data.admin.modules, ["beranda", "profil"]);
    assert.notEqual((await c.call("GET", "/api/admin/profile")).status, 403);
    for (const url of ["/api/admin/facilities", "/api/admin/organization-units", "/api/admin/cms/pages", BASE]) {
      assert.equal((await c.call("GET", url)).status, 403, url);
    }
  });
  await test("tanpa password -> password sementara sekali tampil; email ganda, tanpa halaman, halaman liar ditolak", async () => {
    const ok = await boss.call("POST", BASE, { body: { name: "Staf Dua", email: "dua@example.com", pages: ["ukm"] } });
    assert.equal(ok.status, 201, ok.text);
    assert.equal((await client().login("dua@example.com", ok.json.data.temporaryPassword)).status, 200);
    const dup = await boss.call("POST", BASE, { body: { name: "Kembar", email: "dua@example.com", pages: ["ukm"] } });
    assert.equal(dup.json.code, "EMAIL_TAKEN");
    for (const extra of [{ pages: [] }, { pages: ["akun-admin"] }, { pages: ["ukm"], role: "admin_utama" }]) {
      const r = await boss.call("POST", BASE, { body: { name: "Coba", email: "coba@example.com", ...extra } });
      assert.equal(r.status, 400, JSON.stringify(extra));
    }
  });
  await test("ubah halaman berlaku seketika tanpa login ulang", async () => {
    const c = client(); await c.login("baru@example.com", NEW_PW);
    assert.equal((await boss.call("PATCH", `${BASE}/${newId}`, { body: { pages: ["fasilitas"] } })).status, 200);
    assert.deepEqual((await c.call("GET", "/api/auth/me")).json.data.admin.pages, ["fasilitas"]);
    assert.equal((await c.call("GET", "/api/admin/profile")).status, 403);
  });
  await test("halaman & menu website bisa diberikan per halaman", async () => {
    await boss.call("PATCH", `${BASE}/${newId}`, { body: { pages: ["footer-website"] } });
    const c = client(); await c.login("baru@example.com", NEW_PW);
    assert.notEqual((await c.call("GET", "/api/admin/cms/footer")).status, 403);
    assert.equal((await c.call("GET", "/api/admin/cms/pages")).status, 403);
    assert.equal((await c.call("GET", "/api/admin/cms/menu")).status, 403);
  });
  await test("edit email: sesi dicabut, login pakai email baru; email milik akun lain ditolak", async () => {
    const c = client(); await c.login("baru@example.com", NEW_PW);
    assert.equal((await boss.call("PATCH", `${BASE}/${newId}`, { body: { email: "dua@example.com" } })).json.code, "EMAIL_TAKEN");
    assert.equal((await boss.call("PATCH", `${BASE}/${newId}`, { body: { email: "ganti@example.com" } })).status, 200);
    assert.equal((await c.call("GET", "/api/auth/me")).status, 401);
    assert.equal((await client().login("baru@example.com", NEW_PW)).status, 401);
    assert.equal((await client().login("ganti@example.com", NEW_PW)).status, 200);
  });
  await test("nonaktifkan lalu aktifkan lagi: sesi lama tetap mati", async () => {
    const c = client(); await c.login("ganti@example.com", NEW_PW);
    assert.equal((await boss.call("PATCH", `${BASE}/${newId}`, { body: { isActive: false } })).status, 200);
    assert.equal((await c.call("GET", "/api/auth/me")).status, 401);
    assert.equal((await client().login("ganti@example.com", NEW_PW)).status, 401);
    assert.equal((await boss.call("PATCH", `${BASE}/${newId}`, { body: { isActive: true } })).status, 200);
    assert.equal((await c.call("GET", "/api/auth/me")).status, 401);
    assert.equal((await client().login("ganti@example.com", NEW_PW)).status, 200);
  });
  await test("akun sendiri & sesama admin utama tidak bisa diubah/dihapus; admin biasa 403; tanpa CSRF 403", async () => {
    for (const id of [U, U2]) {
      assert.equal((await boss.call("PATCH", `${BASE}/${id}`, { body: { isActive: false } })).status, 403);
      assert.equal((await boss.call("DELETE", `${BASE}/${id}`)).status, 403);
    }
    assert.equal((await boss.call("DELETE", `${BASE}/${newId}`, { csrf: false })).status, 403);
    const c = client(); await c.login("ganti@example.com", NEW_PW);
    assert.equal((await c.call("POST", BASE, { body: { name: "Xx", email: "x@example.com", pages: ["ukm"] } })).status, 403);
    assert.equal((await c.call("DELETE", `${BASE}/${P}`)).status, 403);
  });
  await test("hapus admin: akun hilang dan tidak bisa login; data terkait -> 409", async () => {
    sb.faults.push({ table: "admins", op: "delete", error: { code: "23503", message: "fk" } });
    assert.equal((await boss.call("DELETE", `${BASE}/${newId}`)).json.code, "ADMIN_HAS_DATA");
    assert.equal((await boss.call("DELETE", `${BASE}/${newId}`)).status, 200);
    assert.ok(!db.admins.some((a) => a.id === newId));
    assert.equal((await client().login("ganti@example.com", NEW_PW)).status, 401);
    assert.equal((await boss.call("DELETE", `${BASE}/${newId}`)).status, 404);
  });

  console.log("7. Rate limit login, konfigurasi");
  await test("login gagal beruntun dibatasi per akun (429)", async () => {
    const c = client(); let last;
    for (let i = 0; i < 12; i++) last = await c.login("off@example.com", "Salah-Banget#1");
    assert.equal(last.status, 429); assert.equal(last.json.code, "TOO_MANY_LOGIN_ATTEMPTS");
  });
  await test("env: TRUST_PROXY=true ditolak; SESSION_COOKIE_SECURE=false di production ditolak; nilai valid diterima", async () => {
    const run = (env) => require("node:child_process").spawnSync(process.execPath, ["-e", "const e=require('./src/config/env');console.log(JSON.stringify({t:e.trustProxy,s:e.session}))"], {
      cwd: path.join(__dirname, ".."), env: { PATH: process.env.PATH, SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", JWT_SECRET: process.env.JWT_SECRET, DOTENV_CONFIG_PATH: "/tmp/tidak-ada.env", ...env }, encoding: "utf8" });
    assert.notEqual(run({ TRUST_PROXY: "true" }).status, 0);
    assert.notEqual(run({ NODE_ENV: "production", FRONTEND_URL: "https://a.id", SESSION_COOKIE_SECURE: "false" }).status, 0);
    assert.notEqual(run({ SESSION_COOKIE_SAMESITE: "none" }).status, 0);
    const ok = run({ NODE_ENV: "production", FRONTEND_URL: "https://a.id", TRUST_PROXY: "1" });
    assert.equal(ok.status, 0, ok.stderr);
    const j = JSON.parse(ok.stdout); assert.equal(j.t, 1); assert.equal(j.s.cookieSecure, true); assert.match(j.s.cookieName, /^__Host-/);
    assert.equal(JSON.parse(run({}).stdout).t, false);
  });
  await test("password sementara/baru tidak muncul di log server", () => {
    assert.ok(!logs.join("\n").match(/Sandi-Baru|Baru-Sekali|Sandi-Lama/));
  });

  server.close();
  origLog(`\nHasil Pengujian Autentikasi Admin: ${passed} lulus, ${failed} gagal`);
  process.exit(failed ? 1 : 0);
})();
