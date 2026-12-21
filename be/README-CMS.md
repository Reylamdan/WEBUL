# CMS Halaman Kustom + Menu Dinamis — Tahap 2 (Backend)

Admin utama bisa membuat halaman dari **blok** (hero, teks, gambar, tombol) tanpa menyentuh kode, dengan **draft/publish**, **riwayat versi**, dan **menu navbar dinamis**. Tahap ini **hanya backend**. Frontend (route `/halaman/[slug]`, renderer blok, editor Puck, menu dinamis di navbar) dikerjakan di tahap berikutnya.

Hanya `admin_utama` yang bisa memakai endpoint admin CMS (`requireAdmin` + `requireMaster`, dicek di backend).

## 1. File

**Baru (18)**
```
supabase/migrations/20261212_cms_pages_and_menu.sql      <- 3 tabel baru (jalankan di STAGING dulu)
supabase/checks/20261212_verify_cms_privileges.sql       <- cek READ-ONLY setelah migration
src/config/cms.js                                        <- konstanta (batas, slug dicadangkan, id menu statis)
src/config/cmsBlocks.js                                  <- definisi blok + validasi + keamanan konten
src/validators/cmsValidator.js
src/services/cmsPageService.js
src/services/cmsMenuService.js
src/controllers/adminCmsPageController.js
src/controllers/adminCmsMenuController.js
src/controllers/adminCmsMediaController.js
src/controllers/publicCmsController.js
src/middleware/uploadCmsImage.js
src/routes/adminCmsRoutes.js
src/routes/publicCmsRoutes.js
scripts/testCmsPages.js                                  <- tes offline (database palsu), 99 pengujian
scripts/smokeCms.js                                      <- smoke test ke server + database SUNGGUHAN (staging)
scripts/seedCmsDemo.js                                   <- isi/hapus data CONTOH ([DEMO]) agar sisi publik FE bisa dilihat
README-CMS.md
```

**Diubah (4, tambahan kecil saja)**
```
src/routes/index.js               +2 require, +2 baris mount (admin/cms dan publik)
src/middleware/rateLimiters.js    +2 limiter (cmsWriteLimiter, cmsMediaUploadLimiter)
src/utils/coverStorage.js         +buildCmsImagePath (awalan cms/ di bucket news-images)
package.json                      +script test:cms, smoke:cms, seed:cms-demo
```
Tidak ada dependensi npm baru (tidak perlu `npm install`). Tidak ada tabel lama yang diubah.

## 2. Pasang di STAGING

1. **Commit/backup** folder `be` dulu.
2. Ekstrak ZIP **langsung ke folder `be`** (root ZIP = isi folder `be`). Pilih *Replace* untuk 4 file yang diubah.
3. Pastikan `.env` menunjuk ke **staging** (cek host, tanpa membuka key):
   ```powershell
   cd "D:\diaz\PROJEK UL\WEBUL\be"
   node -e "require('dotenv').config({quiet:true}); console.log(new URL(process.env.SUPABASE_URL).host)"
   ```
4. Supabase **WEB-UL-STAGING** → SQL Editor:
   1. Tempel isi `supabase/migrations/20261212_cms_pages_and_menu.sql` → Run. Harus sukses tanpa error.
   2. Tempel isi `supabase/checks/20261212_verify_cms_privileges.sql` → Run. Yang diharapkan: query 1 = 3 baris dengan `rls_on = true`; query 2 = **0 baris**; query 3 = **0 baris**; query 4 = daftar constraint.
   - Migration memakai `create table` polos (bukan `if not exists`). Bila nama tabel ternyata sudah ada, perintah **gagal dan dibatalkan seluruhnya**. Jangan dipaksa; kirim pesan error-nya.
   - Migration mengasumsikan `public.admins(id)` bertipe `uuid`. Bila error pada foreign key `admins`, kirim pesan error-nya.
5. Jalankan tes dan server:
   ```powershell
   npm run test:cms
   npm run test:admin-roles
   npm run dev
   ```
6. Di terminal lain, smoke test ke **server yang berjalan** (memakai database dari `.env`, yaitu staging). Pakai akun `admin_utama` staging:
   ```powershell
   $env:SMOKE_EMAIL = "email-admin-utama-staging"
   $env:SMOKE_PASSWORD = "password-nya"
   npm run smoke:cms
   ```
   Opsional: `$env:SMOKE_UPLOAD="1"` (uji unggah gambar; 1 file kecil tertinggal di Storage dan path-nya dicetak), serta `SMOKE_OTHER_EMAIL`/`SMOKE_OTHER_PASSWORD` (akun admin biasa untuk uji 403). Jika `FRONTEND_URL` bukan `http://localhost:3000`, set `SMOKE_ORIGIN` sama dengan itu. Data uji berawalan `[SMOKE]` dan dihapus otomatis di akhir.

7. Untuk melihat hasilnya di frontend (editor admin belum ada), isi data contoh lalu hapus setelah selesai:
   ```powershell
   npm run seed:cms-demo              # membuat halaman + menu contoh berawalan [DEMO]
   npm run seed:cms-demo -- --cleanup # menghapus semuanya
   ```

Setelah staging lulus semua, jalankan **migration yang sama** di project produksi (WEB-UL), lalu deploy kode.

## 3. Rollback

Hapus 3 tabel baru (tabel lain tidak tersentuh; data CMS ikut hilang):
```sql
begin;
drop table if exists public.cms_menu_items;
drop table if exists public.cms_page_versions;
drop table if exists public.cms_pages;
commit;
```
Kode lama tetap jalan tanpa tabel itu selama route baru tidak dipanggil. Untuk menonaktifkan di sisi kode, hapus 2 baris mount di `src/routes/index.js`.

## 4. API

Respons: `{ success, message?, data }`. Error: `{ success:false, message, code, errors? }`. Admin = cookie sesi + header `X-CSRF-Token` (seperti modul lain).

### Admin (`/api/admin/cms`, khusus admin_utama)
| Method | Path | Fungsi |
|---|---|---|
| GET | `/pages?page&limit&status&search` | daftar (ringkas, tanpa isi blok) |
| POST | `/pages` `{title, slug?, description?}` | buat halaman (draft kosong; slug otomatis bila tak diisi) |
| GET | `/pages/:id` | detail: `draft` dan `published` |
| PATCH | `/pages/:id` `{updatedAt, title?, slug?, description?, blocks?}` | simpan draft |
| DELETE | `/pages/:id` | hapus (versi dan item menu yang menaut ikut terhapus) |
| POST | `/pages/:id/publish` `{updatedAt, note?}` | terbitkan draft + simpan versi |
| POST | `/pages/:id/unpublish` `{}` | tarik dari publik (isi terbit tetap tersimpan) |
| GET | `/pages/:id/versions` | riwayat (terbaru dulu) |
| GET | `/pages/:id/versions/:versionNo` | isi satu versi |
| POST | `/pages/:id/restore` `{updatedAt, versionNo}` | muat versi ke **draft** (belum live) |
| POST | `/pages/:id/media` (multipart, field `image`) | unggah gambar -> `{imagePath, imageUrl}` |
| GET / POST | `/menu` | daftar / tambah item |
| PUT | `/menu/order` `{items:[{id,parentId,staticParentId,sortOrder}]}` | atur urutan/induk massal |
| PATCH / DELETE | `/menu/:id` | ubah / hapus item |

### Publik (tanpa login, hanya yang published)
| Method | Path | Respons |
|---|---|---|
| GET | `/api/pages/:slug` | `{ page: { slug, title, description, blocks, publishedAt } }` atau 404 |
| GET | `/api/menu` | `{ topLevel: [...], underStatic: { profil: [...] } }`, href sudah final (`/halaman/<slug>`) |

### Aturan penting untuk frontend
- **`updatedAt` wajib** pada PATCH/publish/restore: kirim nilai `updatedAt` terakhir yang diterima (kunci optimistik). Bila halaman sudah diubah di tempat lain: **409 `PAGE_CONFLICT`**; muat ulang lalu coba lagi.
- Bentuk blok = bentuk `ComponentData` Puck: `{ type, props: { id, ...field } }`. `blocks` dapat langsung menjadi `content` Puck.
- Server mengembalikan `imageUrl` pada blok gambar (dibentuk server). Editor boleh mengirimnya balik; server **membuangnya** dan hanya menyimpan `imagePath`.
- Gambar hanya dari unggahan CMS (`cms/<pageId>/<uuid>.<ext>`). URL gambar bebas ditolak.
- Tautan boleh: `/path`, `https://`, `mailto:`, `tel:`. Menu: hanya `/path` dan `https://`.
- Draft boleh belum lengkap; **publish** memeriksa kelengkapan dan mengembalikan **422 `PAGE_NOT_PUBLISHABLE`** dengan daftar `errors[{blockIndex, blockId, type, field, message}]`.
- Menu: `staticParentId` ∈ `profil, akademik, pmb, lppm, kehidupan, alumni, lpm, laporan` (id menu statis di `site-shell.tsx`); maksimal 3 tingkat; maksimal 200 item.

## 5. Yang sudah dan BELUM diuji

**Sudah (di sandbox saya):**
- `npm run test:cms`: **99 pengujian lulus**, dengan database Supabase palsu. Mencakup akses master-only (403 untuk role lain, 401 tanpa sesi, CSRF), validasi blok dan tautan berbahaya, sanitasi, kunci optimistik, dua publish bersamaan, draft vs terbit, riwayat/restore/retensi 30 versi, unggah gambar, menu (siklus, kedalaman, urutan massal), menu/halaman publik, dan pembatas laju.
- **Uji mutasi:** saya sengaja merusak 5 pengaman (tanpa `requireMaster`, tanpa kunci optimistik, validasi tautan dimatikan, publik membaca draft, sanitasi dimatikan). Tiap perusakan membuat tes gagal, jadi tesnya bermakna. Kode asli sudah dipulihkan.
- **Migration di PostgreSQL 16 sungguhan:** berhasil; 50 pemeriksaan constraint (slug, status, ukuran, FK, unik, cascade, href menu `//host` dan `/\host` ditolak, dll.) lulus; `anon` dan `authenticated` ditolak membaca/menulis; file cek read-only berjalan.
- **Integrasi nyata:** PostgREST 16.8 + PostgreSQL 16 + backend sungguhan + migration role/sesi/CMS. `smoke:cms` lulus 19/19 (juga diulang 17/17, data uji bersih 0/0/0), termasuk login, keunikan slug asli (409), kunci optimistik dengan timestamp asli, cascade, dan kunci `anon` ditolak (HTTP 401).
- **Regresi:** seluruh skrip tes lama yang ada di ZIP lulus. `test:admin-roles` memeriksa matriks role dan route baru ikut terperiksa (dijalankan dengan env palsu).

**Belum / tidak bisa saya uji:**
- **Supabase hosted milikmu:** Storage asli (di sandbox unggah memakai stub), skema tabel `admins` aslimu (di sandbox saya memakai tabel `admins` dasar buatan sendiri), dan policy/privilege bawaan project. Untuk itu ada `smoke:cms` dan file cek SQL yang kamu jalankan di staging.
- Dua skrip yang terdaftar di `package.json` (`test:tracer-study`, `test:tracer-study-aggregator`) **tidak ada di ZIP-mu**, jadi tidak dijalankan. `test:drive` dan `test:oauth` butuh akun Google, tidak dijalankan.
- Frontend belum disentuh. Windows/PowerShell tidak diuji (sandbox Linux).

## 6. Batasan yang disengaja
- Publish tidak atomik antar-tabel (Supabase JS tanpa transaksi). Halaman diubah dengan compare-and-set; riwayat versi ditulis setelahnya. Bila penyimpanan riwayat gagal, halaman tetap terbit, `versionNo` bernilai `null`, dan ada `warning` di respons.
- Menghapus halaman tidak menghapus file gambarnya di Storage (belum ada pembersihan yatim; prefix `cms/<pageId>/`).
- Mengganti slug halaman terbit langsung mengubah URL publik (tanpa redirect dari slug lama).
- Pembatas laju CMS: 600 perubahan/15 menit per admin, 30 unggahan gambar/15 menit. Pembatas umum server (300 request/15 menit per IP) tetap berlaku.
- Blok baru: tambah satu entri di `src/config/cmsBlocks.js` + satu komponen di FE.
