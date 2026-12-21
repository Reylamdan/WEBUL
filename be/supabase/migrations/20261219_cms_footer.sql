-- =====================================================================
-- Footer website yang dikelola admin utama (Halaman & Menu > Footer).
-- Satu baris saja (id = 1) berisi seluruh konfigurasi footer sebagai JSON yang divalidasi backend.
-- Tidak ada baris = website memakai footer bawaan di kode frontend.
--
-- Akses: hanya backend (service_role). RLS aktif, anon/authenticated dicabut.
-- service_role diberi hak EKSPLISIT karena di sebagian project Supabase hak bawaannya tidak ada
-- (gejalanya "permission denied for table" kode 42501).
--
-- ROLLBACK:
--   begin;
--   drop table if exists public.cms_footer_settings;
--   commit;
-- =====================================================================

begin;

create table if not exists public.cms_footer_settings (
  id smallint primary key default 1 check (id = 1),
  config jsonb not null,
  created_by uuid references public.admins(id) on delete set null,
  updated_by uuid references public.admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cms_footer_settings_config_is_object check (jsonb_typeof(config) = 'object'),
  constraint cms_footer_settings_config_size check (octet_length(config::text) <= 65536)
);

alter table public.cms_footer_settings enable row level security;
revoke all on table public.cms_footer_settings from anon, authenticated;
grant select, insert, update, delete on table public.cms_footer_settings to service_role;

commit;
