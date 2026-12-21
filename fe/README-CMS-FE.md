# CMS Halaman Kustom — Frontend (tahap 3 + 4)

Admin utama bisa membuat halaman website dari blok **tanpa menyentuh kode**: menyusunnya dengan editor visual, menerbitkannya, memulihkan versi lama, dan memasangnya di navbar. Pasangannya adalah backend di `be/README-CMS.md`.

## 1. Yang bisa dilakukan admin utama
Sidebar admin → grup **Halaman & Menu** (hanya terlihat oleh admin utama):
- **Halaman Kustom**: daftar halaman (cari, filter status, hapus) dan tombol **+ Buat Halaman**.
- **Editor** (klik Edit): seret blok dari tab **Blocks** ke kanvas, atau pilih blok lewat tab **Outline**; ubah isinya di panel kanan.
  - Blok tersedia: **Hero**, **Teks** (judul, tebal/miring, daftar, kutipan, tautan), **Gambar** (unggah JPEG/PNG/WebP maks 5 MB), **Tombol**.
  - Bilah aksi di atas kanvas: **Pengaturan** (judul, alamat/slug, deskripsi), **Riwayat** (pulihkan versi lama ke draft), **Simpan Draft**, **Terbitkan** / **Terbitkan Perubahan**, **Tarik dari publik**, **Lihat**.
  - Draft tidak terlihat pengunjung sampai diterbitkan. Mengedit halaman yang sudah terbit tidak mengubah tampilan publik sampai **Terbitkan Perubahan**.
  - Bila ada kolom wajib yang belum diisi, terbit ditolak dengan daftar masalah per blok.
  - Bila halaman diubah di tempat lain (tab/admin lain), muncul peringatan konflik dan tombol muat ulang; tidak ada data yang tertimpa diam-diam.
- **Menu Navigasi**: tambah item ke navbar (ke halaman kustom, ke tautan, atau induk dropdown), taruh di tingkat atas, di dalam dropdown menu bawaan (Profil, Akademik, PMB, dst.), atau di bawah item lain (maks 3 tingkat), atur urutan (▲▼), sembunyikan/tampilkan, ubah, hapus.

Halaman publik: `/halaman/<alamat>`. Item menu yang menaut ke halaman yang belum diterbitkan tidak tampil di website.

## 2. File
**Baru**
```
app/halaman/[slug]/page.tsx, not-found.tsx               <- halaman publik (dirender saat request)
app/admin/(panel)/halaman-kustom/page.tsx                <- daftar halaman
app/admin/(panel)/halaman-kustom/[id]/page.tsx           <- editor
app/admin/(panel)/halaman-kustom/menu/page.tsx           <- menu navigasi
components/page-builder/{blocks,page-renderer}.tsx, page-builder.css   <- blok publik (dipakai juga untuk pratinjau editor)
components/admin/halaman-kustom/
    pages-admin.tsx  page-editor.tsx  puck-canvas.tsx  puck-config.tsx
    editor-fields.tsx  editor-toolbar.tsx  editor-dialogs.tsx  menu-admin.tsx  cms-modal.tsx  halaman-kustom.css
lib/cms-api.ts  lib/cms-server.ts  lib/cms-menu.ts       <- tipe, fetch publik, menu dinamis di navbar
lib/cms-admin-api.ts                                     <- klien API admin (CSRF, error terstruktur)
README-CMS-FE.md
```
**Diubah**
```
components/site-shell.tsx         navbar memakai menu bawaan + menu buatan admin; tautan https:// dan tab baru
components/admin/admin-nav-data.ts  +1 grup "Halaman & Menu" (hanya admin utama)
package.json, package-lock.json   +1 dependensi: @puckeditor/core 0.24.2 (dikunci eksak; +85 paket turunan di lock)
```

## 3. Pasang
1. Timpa file dari ZIP ke folder `fe`.
2. **Wajib** `npm install` (atau `npm ci`) di `fe`: ada dependensi baru (editor Puck).
3. Tidak ada variabel `.env` baru. Server Next.js memanggil backend lewat `BACKEND_INTERNAL_URL` atau `NEXT_PUBLIC_API_URL` (aturan sama dengan `rewrites`); menu dinamis dimuat browser lewat `NEXT_PUBLIC_API_URL`.
4. Backend tahap 2 harus sudah terpasang (migration staging dijalankan).
5. Jalankan `npm run dev`, login sebagai admin utama staging, buka **Halaman & Menu → Halaman Kustom**.
6. Sebelum deploy: `npm run build` (mode produksi lebih ketat daripada `npm run dev`).

## 4. Catatan teknis
- **Editor = Puck** (`@puckeditor/core` 0.24.2, MIT). Versi 0.x, jadi dikunci eksak; jangan naikkan tanpa menguji editor. CSS-nya memakai `no-external.css`: versi bawaan `puck.css` mengambil font dari `cdn.puck.run` (pihak ketiga), yang membuat editor gagal dimuat saat CDN tak terjangkau.
- **Pratinjau = tampilan publik.** Editor memakai komponen blok yang sama dengan halaman publik. Kanvas memakai iframe dan zoom otomatis (mis. 32%); ubah ukuran layar dengan tombol perangkat di atas kanvas, atau ciutkan sidebar admin/panel Puck untuk ruang lebih lebar.
- **Rute dinamis dirender saat request** (`export const instant = false` di `/halaman/[slug]` dan `/admin/halaman-kustom/[id]`): header root layout memakai `usePathname()`, dan tanpa baris ini `next build` gagal pada rute berparameter (tidak terlihat di `next dev`).
- **Halaman tidak ada/belum terbit** tampil sebagai "Halaman tidak ditemukan" + `noindex`, dengan status HTTP 200 (streaming). Isi draft tidak pernah dikirim ke browser.
- **Menu dinamis** dimuat browser setelah halaman tampil dan disimpan 5 menit di memori; bila backend tak terjangkau, hanya menu bawaan yang tampil.
- **Keamanan:** akses ditolak untuk non-admin-utama di tiga lapis: path di luar peta modul hanya untuk admin utama (`lib/admin-access.ts` + `proxy.ts`), grup sidebar disembunyikan, dan backend menjawab 403. Isi teks disanitasi backend; gambar hanya dari unggahan CMS.

## 5. Batasan yang perlu diketahui
- Undo/redo editor (↶↷) tidak memutar balik teks di dalam kolom **Teks**; undo bawaan browser (Ctrl+Z) di kolom itu tetap berfungsi.
- Peringatan "perubahan belum disimpan" hanya muncul saat menutup/memuat ulang tab. Berpindah halaman lewat sidebar admin **tidak** memperingatkan; simpan dulu.
- Pemilih halaman di Menu Navigasi menampilkan 50 halaman terbaru.
- Gambar yang diunggah tidak dihapus otomatis dari Storage saat halaman dihapus.
- Hanya 4 blok. Galeri, tabel, FAQ, video, daftar dokumen, dan halaman data (CRUD) belum ada (tahap berikutnya).

## 6. Yang sudah dan BELUM diuji
**Sudah (sandbox saya; Chromium headless 158 + Next.js sungguhan + backend + PostgreSQL + PostgREST nyata):**
- `tsc` 0 error; ESLint file baru/diubah bersih (proyek aslimu punya 68 masalah lint lama di file lain yang tidak saya sentuh).
- Browser sungguhan, mode dev: login; daftar halaman; buat halaman; editor memuat blok; pilih blok lewat Outline; ubah judul (pratinjau berubah, status "belum disimpan"); Simpan Draft; ketik di editor teks kaya; unggah gambar; **seret-dan-lepas menambah blok** (Hero/Teks/Tombol, tersimpan dengan ID valid); Terbitkan (halaman publik berubah); validasi terbit (daftar masalah, publik tidak berubah); Riwayat + pulihkan versi; Pengaturan; deteksi konflik; Tarik dari publik; menu: tambah (halaman/tautan/tanpa tautan/di dropdown bawaan), pohon bersarang, urutan, sembunyikan, hapus; hapus halaman; admin biasa dialihkan dan tidak melihat grup "Halaman & Menu"; situs publik di desktop dan layar 390px tanpa gulir samping; item menu dinamis muncul di navbar.
- Build produksi (`next build`) berhasil, dan 11 dari 12 pemeriksaan alur editor lulus di server produksi (`next start`); yang 1 lagi adalah pengalihan setelah login, lihat bawah.

**Belum / di luar kemampuan uji saya:**
- Browser selain Chromium, layar sentuh/ponsel untuk **editor** (Puck dirancang untuk layar lebar), pembaca layar.
- Tampilan gambar sungguhan dari Supabase Storage (di sandbox, unggah memakai stub: path dan URL benar, tapi file tidak benar-benar disajikan).
- Windows/PowerShell.
- Font Google tidak bisa diunduh di sandbox, jadi build uji memakai **salinan** dengan font diganti; kode asli `layout.tsx` tidak diubah.

**Temuan di luar cakupan perubahan ini (sudah ada sebelumnya):**
- Pada build produksi di sandbox saya, setelah login berhasil halaman tetap di `/admin/login` selama >40 detik (terjadi juga pada FE aslimu tanpa perubahan saya; di `next dev` normal). Mohon cek login di `npm run build && npm start` lokalmu; bisa jadi hanya artefak sandbox.
- Di layar 390px, logo di header publik menimpa tombol ID/EN.
