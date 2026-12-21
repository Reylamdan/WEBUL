-- READ-ONLY: aman dijalankan di Supabase SQL Editor. Tidak mengubah apa pun.
-- Memeriksa hanya tabel CMS baru (cms_pages, cms_page_versions, cms_menu_items).

-- 1) Ketiga tabel ada dan RLS aktif? (harus 3 baris, rls_on = true semua)
select c.relname, c.relrowsecurity as rls_on
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('cms_pages', 'cms_page_versions', 'cms_menu_items')
order by c.relname;

-- 2) Privilege anon/authenticated pada ketiga tabel (hasil yang diharapkan: 0 baris)
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('cms_pages', 'cms_page_versions', 'cms_menu_items')
  and grantee in ('anon', 'authenticated');

-- 3) Policy pada ketiga tabel (hasil yang diharapkan: 0 baris, atau policy yang HANYA untuk service_role)
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('cms_pages', 'cms_page_versions', 'cms_menu_items');

-- 4) Daftar constraint tiap tabel (tinjau manual: harus ada slug_format, status_check,
--    target_exclusive, href_format, dst. seperti di file migration)
select conrelid::regclass as tabel, conname as constraint_name, contype as tipe
from pg_constraint
where conrelid in ('public.cms_pages'::regclass, 'public.cms_page_versions'::regclass, 'public.cms_menu_items'::regclass)
order by 1, 2;
