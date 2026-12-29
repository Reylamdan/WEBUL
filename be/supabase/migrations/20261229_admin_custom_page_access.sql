-- Admin khusus: admin utama memilih halaman yang boleh dibuka per akun.
-- ADDITIVE: menambah satu kolom dan satu nilai role. Admin yang sudah ada tidak berubah.
-- Jalankan di Supabase SQL Editor (staging dulu) SEBELUM deploy backend versi ini.

begin;

alter table public.admins add column if not exists page_access jsonb;

alter table public.admins drop constraint if exists admins_role_check;
alter table public.admins
  add constraint admins_role_check
  check (role in (
    'admin_utama',
    'admin_profil',
    'admin_pmb',
    'admin_kehidupan_kampus',
    'admin_lpm',
    'admin_beranda',
    'admin_custom'
  ));

alter table public.admins drop constraint if exists admins_page_access_check;
alter table public.admins
  add constraint admins_page_access_check
  check (
    (page_access is null or jsonb_typeof(page_access) = 'array')
    and (role <> 'admin_custom' or page_access is not null)
  );

commit;

-- ROLLBACK (hapus dulu / ubah role semua akun 'admin_custom'):
--   alter table public.admins drop constraint if exists admins_page_access_check;
--   alter table public.admins drop column if exists page_access;
--   lalu pasang lagi admins_role_check dari 20261124_add_admin_roles.sql
