-- READ-ONLY: aman dijalankan di Supabase SQL Editor. Tidak mengubah apa pun.
-- Memeriksa hanya objek yang terkait autentikasi admin (bukan pemeriksaan ulang seluruh schema).

-- 1) RLS aktif pada admins dan admin_sessions? (harus true)
select c.relname, c.relrowsecurity as rls_on
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('admins', 'admin_sessions');

-- 2) Privilege anon/authenticated pada kedua tabel (hasil yang diharapkan: 0 baris)
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('admins', 'admin_sessions')
  and grantee in ('anon', 'authenticated');

-- 3) Privilege tingkat KOLOM pada password_hash untuk anon/authenticated (hasil yang diharapkan: 0 baris)
select grantee, table_name, column_name, privilege_type
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'admins'
  and column_name in ('password_hash', 'session_version')
  and grantee in ('anon', 'authenticated');

-- 4) Policy pada kedua tabel (hasil yang diharapkan: 0 baris, atau policy yang HANYA untuk service_role)
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('admins', 'admin_sessions');

-- 5) View/function yang menyebut admins atau password_hash (tinjau manual: tidak boleh ada yang dapat dipanggil anon/authenticated)
select 'view' as kind, table_name as name from information_schema.views
where table_schema = 'public' and view_definition ilike '%password_hash%'
union all
select 'function', p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and pg_get_functiondef(p.oid) ilike '%password_hash%';
