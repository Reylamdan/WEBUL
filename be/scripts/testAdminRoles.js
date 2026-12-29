// Tes offline: matriks akses role admin per halaman. Jalankan: npm run test:admin-roles
const path = require("path");
process.env.SUPABASE_URL ||= "https://fake-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY ||= "fake-service-role-key";
process.env.JWT_SECRET ||= "test-secret-".padEnd(48, "x");
process.chdir(path.join(__dirname, ".."));
const root = path.join(__dirname, "..", "src") + "/";
const roles = require(root + "config/adminRoles");
const { requirePage, requireMaster, requireVideoModuleAccess } = require(root + "middleware/requireModule");
const requireAdmin = require(root + "middleware/requireAdmin");
const fs = require("fs");

// 1) Setiap router admin* harus memasang requireAdmin lalu penjaga modul
let bad = 0;
for (const f of fs.readdirSync(root + "routes").filter((x) => /^admin.*Routes\.js$/.test(x))) {
  const router = require(root + "routes/" + f);
  const layers = router.stack.filter((l) => !l.route).map((l) => l.handle);
  const hasAdmin = layers.includes(requireAdmin);
  const guards = layers.filter((h) => h !== requireAdmin && h.length === 3 && h.name !== "router");
  const video = f === "adminVideoRoutes.js";
  const ok = hasAdmin && (video || guards.length >= 1);
  if (!ok) { bad++; console.log("TANPA PENJAGA MODUL:", f); }
}
console.log("router admin tanpa penjaga:", bad);
if (bad) process.exitCode = 1;

// 2) Matriks akses
const adminOf = (role, page_access) => ({ role, page_access, pages: roles.getAdminPages({ role, page_access }) });
const run = (mw, admin) => new Promise((res) => mw({ admin, params: {} }, {}, (err) => res(err ? err.statusCode : 200)));
const G = roles.PAGE_GROUPS;
const expect = {
  admin_utama: roles.ASSIGNABLE_PAGES,
  admin_profil: G.profil,
  admin_pmb: G.pmb,
  admin_kehidupan_kampus: G.kehidupan_kampus,
  admin_lpm: G.lpm,
  admin_beranda: [...G.beranda, ...G.asisten_ai, ...G.laporan_rektor, ...G.alumni, ...G.akademik],
  admin_custom: ["beranda", "profil-halaman"],
};
(async () => {
  let wrong = 0;
  for (const role of roles.ROLE_KEYS) for (const page of roles.ASSIGNABLE_PAGES) {
    const admin = adminOf(role, role === "admin_custom" ? expect.admin_custom : undefined);
    const want = expect[role].includes(page) ? 200 : 403;
    if ((await run(requirePage(page), admin)) !== want) { wrong++; console.log("SALAH:", role, page); }
  }
  const check = (ok, label) => { if (!ok) { wrong++; console.log("SALAH:", label); } };
  check((await run(requirePage("rpl"), adminOf("hacker", ["rpl"]))) === 403, "role tak dikenal ditolak");
  check(adminOf("admin_custom", ["akun-admin", "ngawur"]).pages.length === 0, "halaman tak dikenal dibuang");
  check(adminOf("admin_custom", null).pages.length === 0, "custom tanpa daftar = tanpa akses");
  check((await run(requireMaster, adminOf("admin_custom", roles.ASSIGNABLE_PAGES))) === 403, "custom bukan master");
  const vid = (admin, module) => new Promise((res) => requireVideoModuleAccess({ admin, params: { module } }, {}, (e) => res(e ? e.statusCode : 200)));
  check((await vid(adminOf("admin_custom", ["berita-terkini"]), "news")) === 200, "video berita");
  check((await vid(adminOf("admin_custom", ["berita-terkini"]), "announcements")) === 403, "video pengumuman");
  check((await vid(adminOf("admin_beranda"), "homepage-videos")) === 200, "video beranda");
  try { requirePage("typo"); check(false, "typo harus gagal"); } catch { /* benar */ }

  // ID menu sidebar FE harus sama persis dengan kunci halaman BE (dilewati bila folder fe tidak ada).
  const navFile = path.join(__dirname, "..", "..", "fe", "components", "admin", "admin-nav-data.ts");
  if (fs.existsSync(navFile)) {
    const ids = [...fs.readFileSync(navFile, "utf8").matchAll(/^\s+id: "([a-z0-9-]+)"/gm)].map((m) => m[1]);
    const nav = ids.filter((id) => !["akun-admin", "password-saya"].includes(id)).sort();
    check(JSON.stringify(nav) === JSON.stringify([...roles.ASSIGNABLE_PAGES].sort()), `menu FE != halaman BE: ${nav}`);
  }
  console.log(wrong ? `GAGAL: ${wrong} pemeriksaan salah` : "OK: seluruh matriks sesuai");
  if (wrong) process.exitCode = 1;
  process.exit();
})();
