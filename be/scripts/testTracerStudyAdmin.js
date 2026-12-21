// Pengujian OFFLINE API admin Tracer Study (/api/admin/tracer-study).
// Admin hanya MELIHAT dan MENGUNDUH data kiriman alumni (form di halaman user).
// Supabase diganti versi palsu di memori: TIDAK ada jaringan, kredensial, atau data asli tersentuh.
//
//   node scripts/testTracerStudyAdmin.js

process.env.NODE_ENV = "test";
process.env.SUPABASE_URL = "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-role-key";
process.env.JWT_SECRET = "test-secret-".padEnd(48, "x");
require("./lib/legacyBearerShim"); // adapter tes: Bearer lama -> cookie sesi (lihat berkas itu)
process.env.FRONTEND_URL = "http://localhost:3000";

const assert = require("node:assert/strict");
const path = require("node:path");
const jwt = require("jsonwebtoken");

const { createFakeSupabase } = require("./lib/fakeSupabase");
const sb = createFakeSupabase();
const supabasePath = sb.install();
const { db } = sb;

const logs = [];
console.error = (...a) => logs.push(a.join(" "));

const loadFreshApp = () => {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(path.join(__dirname, "..", "src")) && key !== supabasePath) delete require.cache[key];
  }
  delete require.cache[require.resolve("../app")];
  return require("../app");
};

const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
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
    console.log(`  GAGAL ${name}\n        ${String(e.message).split("\n").slice(0, 4).join("\n        ")}`);
  }
};

// Tiga alumni (dua tahun 2025, satu 2024) beserta jawabannya.
const seed = () => {
  db.tracer_study_responses = [
    { id: "1", survey_year: 2025, study_program: "Manajemen", answers: { f8: 1, f14: 1, f502: 3, f505: 4000000 } },
    { id: "2", survey_year: 2025, study_program: "Akuntansi", answers: { f8: 5 } },
    { id: "3", survey_year: 2024, study_program: "Manajemen", answers: { f8: 1, f14: 4, f502: -2, f505: 12000000 } },
  ];
  const base = { graduation_year: 2023, phone: null, submission_channel: "form" };
  db.tracer_study_alumni = [
    { ...base, id: uuid(1), survey_year: 2025, full_name: "Ani", nim: "A001", study_program: "Manajemen", email: "ani@x.id", response_id: "1", created_at: "2025-03-01T00:00:00Z" },
    { ...base, id: uuid(2), survey_year: 2025, full_name: "Budi", nim: "A002", study_program: "Akuntansi", email: "budi@x.id", response_id: "2", created_at: "2025-03-02T00:00:00Z" },
    { ...base, id: uuid(3), survey_year: 2024, full_name: "Citra", nim: "A003", study_program: "Manajemen", email: "citra@x.id", response_id: "3", created_at: "2024-03-02T00:00:00Z" },
  ];
};

(async () => {
  db.admins = [
    {
      id: ADMIN_ID,
      name: "Admin Uji",
      email: "admin@example.com",
      role: "admin_utama",
      is_active: true,
      last_login_at: null,
      created_at: new Date().toISOString(),
    },
  ];
  seed();

  const app = loadFreshApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  const TOKEN = jwt.sign({ role: "admin" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    issuer: "universitas-lia-api",
    subject: ADMIN_ID,
    expiresIn: "1h",
  });

  const call = async (method, url, { body, token = TOKEN } = {}) => {
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, ok: res.ok, body: json };
  };

  const B = "/api/admin/tracer-study";

  console.log("\n--- Autentikasi ---");
  for (const [method, url] of [
    ["GET", `${B}/filters`],
    ["GET", `${B}/summary`],
    ["GET", `${B}/submissions`],
    ["GET", `${B}/submissions/ids`],
    ["POST", `${B}/export`],
    ["DELETE", `${B}/submissions/${uuid(1)}`],
  ]) {
    await test(`${method} ${url} menolak tanpa token`, async () => {
      const r = await call(method, url, { token: null });
      assert.equal(r.status, 401);
    });
  }

  console.log("\n--- Admin tidak bisa menambah / mengubah / import ---");
  for (const [method, url] of [
    ["POST", `${B}/responses`],
    ["PATCH", `${B}/responses/1`],
    ["POST", `${B}/import`],
    ["DELETE", `${B}/years/2025?confirm=2025`],
  ]) {
    await test(`${method} ${url} tidak tersedia lagi`, async () => {
      const r = await call(method, url, { body: method === "DELETE" ? undefined : {} });
      assert.equal(r.status, 404);
    });
  }

  console.log("\n--- Daftar & filter ---");
  await test("GET /filters memuat tahun (dengan jumlah) dan program", async () => {
    const r = await call("GET", `${B}/filters`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.years, [
      { year: 2025, total: 2 },
      { year: 2024, total: 1 },
    ]);
    assert.deepEqual(r.body.data.programs, ["Akuntansi", "Manajemen"]);
  });
  await test("GET /submissions menggabungkan data diri dan jawaban, terbaru di atas", async () => {
    const r = await call("GET", `${B}/submissions`);
    assert.equal(r.status, 200);
    const { items, pagination } = r.body.data;
    assert.equal(pagination.total, 3);
    assert.deepEqual(items.map((i) => i.fullName), ["Budi", "Ani", "Citra"]);
    assert.equal(items[1].f505, 4000000);
    assert.equal(items[0].f14, null);
    assert.equal(items[1].email, "ani@x.id");
  });
  await test("GET /submissions memfilter tahun dan program", async () => {
    const r = await call("GET", `${B}/submissions?year=2025&program=Manajemen`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.items.map((i) => i.fullName), ["Ani"]);
  });
  await test("GET /submissions halaman di luar jangkauan -> kosong dengan total benar", async () => {
    const r = await call("GET", `${B}/submissions?page=9&limit=2`);
    assert.equal(r.status, 200);
    assert.equal(r.body.data.items.length, 0);
    assert.equal(r.body.data.pagination.total, 3);
  });
  await test("GET /submissions menolak limit > 100", async () => {
    const r = await call("GET", `${B}/submissions?limit=101`);
    assert.equal(r.status, 400);
  });
  await test("GET /submissions/ids mengembalikan semua id sesuai filter", async () => {
    const r = await call("GET", `${B}/submissions/ids?year=2025`);
    assert.equal(r.status, 200);
    assert.deepEqual([...r.body.data.ids].sort(), [uuid(1), uuid(2)]);
    assert.equal(r.body.data.capped, false);
  });
  await test("Data kiriman tidak membocorkan response_id", async () => {
    const r = await call("GET", `${B}/submissions`);
    assert.equal("response_id" in r.body.data.items[0], false);
  });

  console.log("\n--- Statistik admin ---");
  await test("GET /summary hanya menghitung kiriman alumni (data lama diabaikan)", async () => {
    db.tracer_study_responses.push({ id: "legacy", survey_year: 2025, study_program: "Manajemen", answers: { f8: 1, f505: 99000000 } });
    const r = await call("GET", `${B}/summary`);
    assert.equal(r.status, 200);
    assert.equal(r.body.data.totalRespondents, 3);
    const f505 = r.body.data.metrics.find((m) => m.key === "f505");
    assert.equal(f505.average, 8000000);
    const f = await call("GET", `${B}/summary?year=2024`);
    assert.equal(f.body.data.totalRespondents, 1);
    db.tracer_study_responses = db.tracer_study_responses.filter((x) => x.id !== "legacy");
  });

  console.log("\n--- Ekspor untuk PDF ---");
  await test("POST /export mengembalikan data terpilih + statistik dari data itu saja", async () => {
    const r = await call("POST", `${B}/export`, { body: { ids: [uuid(1), uuid(3)] } });
    assert.equal(r.status, 200);
    const d = r.body.data;
    assert.equal(d.total, 2);
    assert.deepEqual(d.years, [2024, 2025]);
    assert.equal(d.summary.totalRespondents, 2);
    const f8 = d.summary.metrics.find((m) => m.key === "f8");
    assert.equal(f8.items.find((i) => i.key === "bekerja").count, 2);
    const f505 = d.summary.metrics.find((m) => m.key === "f505");
    assert.equal(f505.average, 8000000);
  });
  await test("POST /export menolak daftar kosong", async () => {
    const r = await call("POST", `${B}/export`, { body: { ids: [] } });
    assert.equal(r.status, 400);
  });
  await test("POST /export menolak id bukan UUID dan field asing", async () => {
    assert.equal((await call("POST", `${B}/export`, { body: { ids: ["1"] } })).status, 400);
    assert.equal((await call("POST", `${B}/export`, { body: { ids: [uuid(1)], x: 1 } })).status, 400);
  });
  await test("POST /export id yang tidak ada -> 404", async () => {
    const r = await call("POST", `${B}/export`, { body: { ids: [uuid(99)] } });
    assert.equal(r.status, 404);
    assert.equal(r.body.code, "SUBMISSION_NOT_FOUND");
  });
  await test("POST /export membatasi 500 data", async () => {
    const ids = Array.from({ length: 501 }, (_, i) => uuid(i + 1));
    assert.equal((await call("POST", `${B}/export`, { body: { ids } })).status, 400);
  });

  console.log("\n--- Hapus kiriman ---");
  await test("DELETE /submissions/:id menghapus data diri dan jawabannya", async () => {
    const r = await call("DELETE", `${B}/submissions/${uuid(2)}`);
    assert.equal(r.status, 200);
    assert.equal(db.tracer_study_alumni.some((x) => x.id === uuid(2)), false);
    assert.equal(db.tracer_study_responses.some((x) => x.id === "2"), false);
    assert.equal(db.tracer_study_alumni.length, 2);
    assert.equal(db.tracer_study_responses.length, 2);
  });
  await test("DELETE /submissions/:id yang tidak ada -> 404", async () => {
    const r = await call("DELETE", `${B}/submissions/${uuid(2)}`);
    assert.equal(r.status, 404);
  });
  await test("DELETE /submissions/:id dengan id tidak valid -> 400", async () => {
    const r = await call("DELETE", `${B}/submissions/abc`);
    assert.equal(r.status, 400);
  });

  console.log("\n--- Endpoint publik tidak terpengaruh ---");
  await test("GET /api/tracer-study/summary tetap berjalan tanpa login", async () => {
    const r = await call("GET", "/api/tracer-study/summary", { token: null });
    assert.equal(r.status, 200);
    assert.equal(r.body.success, true);
  });

  server.close();
  console.log(`\nHasil: ${passed} lulus, ${failed} gagal.\n`);
  process.exit(failed > 0 ? 1 : 0);
})();
