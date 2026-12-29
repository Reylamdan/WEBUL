# Autentikasi Admin & Pengelolaan Password

Dokumen ini menjelaskan sesi admin berbasis cookie HttpOnly, pencabutan sesi, CSRF/CORS, dan pengelolaan password
oleh `admin_utama`. Pengujian: `npm run test:admin-auth` (offline, Supabase palsu di memori).

## Arsitektur singkat
- Login (`POST /api/auth/login`) membuat baris di `admin_sessions` dan mengirim JWT (klaim `sub`, `role`, `sid`) sebagai
  cookie **HttpOnly** (`SameSite=Lax` default, `Secure` di production, nama `__Host-lia_admin_session` saat Secure).
  JWT **tidak** ada di body respons dan tidak terbaca JavaScript. Header `Authorization: Bearer` tidak lagi diterima.
- Setiap request admin (`requireAdmin`) memeriksa: JWT valid -> baris sesi ada, milik admin itu, belum dicabut/kedaluwarsa
  -> `admins.session_version` sama dengan versi sesi -> akun masih aktif -> (untuk POST/PUT/PATCH/DELETE) CSRF.
- Frontend (Next.js) meneruskan `/api/auth/*` dan `/api/admin/*` ke backend lewat `rewrites`, jadi cookie milik origin
  frontend dan **server Next.js dapat memverifikasinya** (`proxy.ts` + layout `app/admin/(panel)`), tanpa token di JS.

## Pencabutan sesi
| Peristiwa | Efek |
| --- | --- |
| Logout (`POST /api/auth/logout`) | baris sesi di-`revoked_at`, cookie dihapus |
| Password admin diganti (oleh admin_utama / diri sendiri) | `session_version` naik (satu UPDATE bersyarat bersama hash baru) + semua baris sesi dicabut |
| Akun dinonaktifkan (`is_active=false`) | sesi langsung ditolak pada request berikutnya |
| JWT/baris sesi kedaluwarsa | ditolak (cek di JWT **dan** di database) |

## CSRF & CORS
- Request yang mengubah data wajib header `X-CSRF-Token` (HMAC dari id sesi; diberikan oleh `/auth/login` dan `/auth/me`)
  dan, bila ada, `Origin`/`Referer` harus termasuk `FRONTEND_URL`.
- CORS: hanya origin di `FRONTEND_URL`, `credentials: true`, header yang diizinkan `Content-Type, X-CSRF-Token`.

## Endpoint (semua `requireAdmin` + `requireMaster`, role lain -> 403)
| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/api/auth/login` | login, set cookie |
| GET | `/api/auth/me` | profil + token CSRF |
| POST | `/api/auth/logout` | cabut sesi |
| GET | `/api/admin/admin-accounts` | daftar akun (tanpa hash) |
| PUT | `/api/admin/admin-accounts/:id/password` | admin_utama menetapkan password akun lain `{newPassword, confirmPassword}` |
| POST | `/api/admin/admin-accounts/:id/temporary-password` | password sementara acak (ditampilkan sekali di respons) |
| PUT | `/api/admin/admin-accounts/me/password` | ganti password sendiri `{currentPassword, newPassword, confirmPassword}` |

Aturan: tidak ada jalan pintas untuk akun sendiri (`/:id/...` dengan id sendiri -> 403, wajib password lama); admin_utama
tidak dapat mengubah password sesama admin_utama (hak sederajat) — hanya akun dengan hak lebih rendah.
Kebijakan password: >= 12 karakter, huruf kecil+besar, angka, simbol, maks 72 byte, tidak memuat bagian email, bukan
password umum. Disimpan sebagai bcrypt (12 rounds). Tidak ada endpoint untuk membaca password.

## Kelola akun admin & hak akses per halaman
Hanya `admin_utama`. Berlaku untuk akun lain yang haknya lebih rendah (bukan diri sendiri / sesama admin_utama).

| Method | Path | Fungsi |
| --- | --- | --- |
| POST | `/api/admin/admin-accounts` | tambah admin `{name, email, pages[], newPassword?, confirmPassword?}`; tanpa password = password sementara |
| PATCH | `/api/admin/admin-accounts/:id` | `{name?, email?, pages?, isActive?}`; ganti email / nonaktif mencabut semua sesi |
| DELETE | `/api/admin/admin-accounts/:id` | hapus permanen; `409 ADMIN_HAS_DATA` bila masih direferensikan data lain |

- Daftar halaman ada di `src/config/adminRoles.js` (`ASSIGNABLE_PAGES`), sama dengan `id` menu di `fe/components/admin/admin-nav-data.ts`.
  Route dijaga `requirePage(...)`. Halaman akun admin tidak bisa diberikan.
- Admin baru ber-role `admin_custom` (kolom `admins.page_access`). Halaman `halaman-kustom` juga boleh mengubah item menu
  (dipakai dialog penempatan menu).
- **Jalankan `supabase/migrations/20261229_admin_custom_page_access.sql` sebelum deploy backend**, kalau tidak semua
  request admin gagal (kolom `page_access` belum ada).

## Konfigurasi yang harus disesuaikan saat hosting ditentukan
1. `NODE_ENV=production`, `FRONTEND_URL=https://<domain-frontend>` (persis origin yang dipakai browser).
2. `TRUST_PROXY=<jumlah hop>`: **wajib dipikirkan**. Frontend meneruskan request lewat proxy Next.js, sehingga tanpa
   `TRUST_PROXY` semua klien tampak berasal dari satu IP (rate limit per-IP jadi bersama). Hitung hop sebenarnya
   (proxy Next.js + load balancer/CDN hosting). Jangan memakai `true`. Rate limit login juga dihitung per-email sebagai pengaman.
3. Frontend: `BACKEND_INTERNAL_URL=https://<alamat-backend>` (server-side, bukan NEXT_PUBLIC). Backend harus HTTPS.
4. Jalankan migration `supabase/migrations/20261209_admin_sessions_and_password_management.sql` di staging lalu produksi
   **sebelum** deploy backend; setelah itu semua admin login ulang satu kali.
5. Jalankan `supabase/checks/20261209_verify_admin_auth_privileges.sql` (read-only) dan tinjau hasilnya.
