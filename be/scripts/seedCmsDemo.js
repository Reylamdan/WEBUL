// Mengisi data CONTOH CMS (halaman + menu) lewat API agar sisi publik frontend bisa langsung dilihat
// sebelum editor admin tersedia. Pakai project STAGING. Server backend harus sedang jalan.
//
//   $env:SMOKE_EMAIL = "email-admin-utama-staging"
//   $env:SMOKE_PASSWORD = "password-nya"
//   npm run seed:cms-demo              # buat data contoh
//   npm run seed:cms-demo -- --cleanup # hapus semua data contoh ([DEMO])
//
// Variabel opsional: API_URL (default http://localhost:5000), SMOKE_ORIGIN (default http://localhost:3000,
// harus sama dengan FRONTEND_URL server), SMOKE_ALLOW_REMOTE=1 bila API_URL bukan localhost.
// Kredensial tidak pernah dicetak. Semua data contoh berawalan "[DEMO]".
const API_URL = (process.env.API_URL || "http://localhost:5000").replace(/\/+$/, "");
const ORIGIN = process.env.SMOKE_ORIGIN || "http://localhost:3000";
const EMAIL = process.env.SMOKE_EMAIL || "";
const PASSWORD = process.env.SMOKE_PASSWORD || "";
const CLEANUP = process.argv.includes("--cleanup");
const PREFIX = "[DEMO]";

if (!EMAIL || !PASSWORD) {
  console.error("Isi dulu SMOKE_EMAIL dan SMOKE_PASSWORD (lihat komentar di bagian atas file ini).");
  process.exit(2);
}
if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(API_URL) && process.env.SMOKE_ALLOW_REMOTE !== "1") {
  console.error(`API_URL (${API_URL}) bukan localhost. Set SMOKE_ALLOW_REMOTE=1 bila Anda yakin itu STAGING.`);
  process.exit(2);
}

let cookie = "";
let csrf = "";
const call = async (method, url, body) => {
  const headers = { Origin: ORIGIN };
  if (cookie) { headers.Cookie = cookie; headers["X-CSRF-Token"] = csrf; }
  let payload;
  if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(API_URL + url, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  if (!res.ok) throw new Error(`${method} ${url} -> HTTP ${res.status}${json && json.message ? `: ${json.message}` : ""}`);
  return { res, json };
};
const admin = (m, u, b) => call(m, `/api/admin/cms${u}`, b);

const findDemo = async () => {
  const pages = (await admin("GET", `/pages?search=${encodeURIComponent(PREFIX)}&limit=50`)).json.data.items;
  const menu = (await admin("GET", "/menu")).json.data.items.filter((item) => item.label.startsWith(PREFIX));
  return { pages, menu };
};

(async () => {
  const { res, json } = await call("POST", "/api/auth/login", { email: EMAIL, password: PASSWORD });
  cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  csrf = json.data.csrfToken;
  const role = json.data.admin && json.data.admin.role;
  if (role && role !== "admin_utama") throw new Error(`Akun ini berperan "${role}"; fitur CMS khusus admin_utama.`);

  const existing = await findDemo();

  if (CLEANUP) {
    for (const item of existing.menu) await admin("DELETE", `/menu/${item.id}`);
    for (const page of existing.pages) await admin("DELETE", `/pages/${page.id}`);
    console.log(`Dihapus: ${existing.pages.length} halaman dan ${existing.menu.length} item menu contoh.`);
    return;
  }

  if (existing.pages.length > 0 || existing.menu.length > 0) {
    throw new Error('Data contoh sudah ada. Hapus dulu dengan: npm run seed:cms-demo -- --cleanup');
  }

  const create = async (title, blocks, description) => {
    let page = (await admin("POST", "/pages", { title })).json.data.page;
    page = (await admin("PATCH", `/pages/${page.id}`, { updatedAt: page.updatedAt, blocks, description })).json.data.page;
    return page;
  };
  const publish = async (page) =>
    (await admin("POST", `/pages/${page.id}/publish`, { updatedAt: page.updatedAt })).json.data.page;

  let sejarah = await create(
    `${PREFIX} Sejarah Singkat`,
    [
      { type: "hero", props: { id: "hero-1", title: "Sejarah Singkat Universitas LIA", subtitle: "Halaman contoh yang dibuat dari blok, tanpa menyentuh kode.", buttonLabel: "Lihat Program Studi", buttonHref: "/akademik" } },
      { type: "richText", props: { id: "teks-1", html: "<h2>Awal Berdiri</h2><p>Ini <strong>teks contoh</strong> dengan <a href=\"/profil\">tautan internal</a>.</p><ul><li>Poin satu</li><li>Poin dua</li></ul><blockquote>Kutipan contoh.</blockquote>" } },
      { type: "button", props: { id: "tombol-1", label: "Hubungi Kami", href: "/pmb", variant: "primary", align: "left" } },
    ],
    "Halaman contoh sejarah singkat."
  );
  sejarah = await publish(sejarah);

  let info = await create(
    `${PREFIX} Informasi Umum`,
    [
      { type: "richText", props: { id: "teks-2", html: "<p>Halaman contoh <em>tanpa hero</em>: judul halaman otomatis menjadi judul utama.</p>" } },
      { type: "button", props: { id: "tombol-2", label: "Situs contoh", href: "https://example.org", variant: "secondary", align: "center" } },
    ],
    "Halaman contoh tanpa hero."
  );
  info = await publish(info);

  await create(`${PREFIX} Halaman Draft`, [{ type: "richText", props: { id: "teks-3", html: "<p>Halaman ini belum diterbitkan; tidak boleh terlihat publik.</p>" } }]);

  await admin("POST", "/menu", { label: `${PREFIX} Sejarah`, pageId: sejarah.id });
  const group = (await admin("POST", "/menu", { label: `${PREFIX} Layanan` })).json.data.item;
  await admin("POST", "/menu", { label: `${PREFIX} Informasi Umum`, pageId: info.id, parentId: group.id });
  await admin("POST", "/menu", { label: `${PREFIX} Sejarah (di Profil)`, pageId: sejarah.id, staticParentId: "profil" });

  console.log("Data contoh dibuat. Buka di frontend:");
  console.log(`  /halaman/${sejarah.slug}   (hero + teks + tombol)`);
  console.log(`  /halaman/${info.slug}   (tanpa hero)`);
  console.log("  Menu: item '[DEMO] Sejarah' dan '[DEMO] Layanan' di navbar, serta '[DEMO] Sejarah (di Profil)' di dropdown Profil.");
  console.log("Hapus semuanya dengan: npm run seed:cms-demo -- --cleanup");
})().catch((error) => {
  console.error(`GAGAL: ${error.message}`);
  process.exit(1);
});
