-- Role admin: satu admin utama (akses penuh) + 5 admin per-modul.
-- Jalankan di Supabase SQL Editor SEBELUM deploy backend versi ini.
--
-- Admin yang SUDAH ADA otomatis menjadi 'admin_utama' (perilaku lama tidak berubah).
-- Setelah kolom terisi, default dihapus: admin baru WAJIB menyebut role secara eksplisit,
-- supaya lupa mengisi role tidak diam-diam menghasilkan akun dengan akses penuh.

alter table public.admins
  add column if not exists role text not null default 'admin_utama';

alter table public.admins alter column role drop default;

alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins
  add constraint admins_role_check
  check (role in (
    'admin_utama',
    'admin_profil',
    'admin_pmb',
    'admin_kehidupan_kampus',
    'admin_lpm',
    'admin_beranda'
  ));

-- Mengubah role admin yang sudah ada (contoh):
--   update public.admins set role = 'admin_pmb' where email = 'staf.pmb@contoh.ac.id';
