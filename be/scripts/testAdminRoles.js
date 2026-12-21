// Tes offline: matriks akses role admin per modul. Jalankan: npm run test:admin-roles
const path = require("path");
process.chdir(path.join(__dirname, ".."));
const root = path.join(__dirname, "..", "src") + "/";
const roles = require(root + "config/adminRoles");
const { requireModule, requireMaster, requireVideoModuleAccess } = require(root + "middleware/requireModule");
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
const run = (mw, role) => new Promise((res) => mw({ admin: { role }, params: {} }, {}, (err) => res(err ? err.statusCode : 200)));
const mods = roles.ALL_MODULES;
console.log("\nmodul".padEnd(18) + roles.ROLE_KEYS.map((r) => r.replace("admin_", "").slice(0, 9).padEnd(10)).join(""));
(async () => {
  for (const m of mods) {
    let row = m.padEnd(18);
    for (const r of roles.ROLE_KEYS) row += String(await run(requireModule(m), r)).padEnd(10);
    console.log(row);
  }
  console.log("role tak dikenal  ->", await run(requireModule("pmb"), "hacker"), "| role undefined ->", await run(requireModule("pmb"), undefined));
  console.log("requireMaster: utama", await run(requireMaster, "admin_utama"), "pmb", await run(requireMaster, "admin_pmb"));
  const vid = (role, module) => new Promise((res) => requireVideoModuleAccess({ admin: { role }, params: { module } }, {}, (e) => res(e ? e.statusCode : 200)));
  console.log("video news: kampus", await vid("admin_kehidupan_kampus", "news"), "beranda", await vid("admin_beranda", "news"),
    "| homepage-videos: beranda", await vid("admin_beranda", "homepage-videos"), "kampus", await vid("admin_kehidupan_kampus", "homepage-videos"), "| ngawur", await vid("admin_pmb", "x"));
  const expect = { admin_profil: ["profil"], admin_pmb: ["pmb"], admin_kehidupan_kampus: ["kehidupan_kampus"], admin_lpm: ["lpm"],
    admin_beranda: ["beranda", "asisten_ai", "laporan_rektor", "alumni", "akademik"], admin_utama: mods };
  let wrong = 0;
  for (const r of roles.ROLE_KEYS) for (const m of mods) {
    const want = expect[r].includes(m) ? 200 : 403;
    if ((await run(requireModule(m), r)) !== want) { wrong++; console.log("SALAH:", r, m); }
  }
  console.log(wrong ? `GAGAL: ${wrong} sel salah` : "OK: seluruh matriks sesuai");
  if (wrong) process.exitCode = 1;
  try { requireModule("typo"); } catch (e) { console.log("typo modul ->", e.message); }
  process.exit(0);
})();
