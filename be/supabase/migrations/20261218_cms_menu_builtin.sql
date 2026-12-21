-- =====================================================================
-- Navbar sepenuhnya dikelola admin: menu bawaan (yang semula tertulis di kode frontend) disalin
-- sebagai baris di cms_menu_items dan ditandai dengan builtin_key (kunci tetap per item, mis.
-- 'profil.sejarah'). Penyalinan dilakukan admin dari halaman Menu Navigasi (tombol "Kelola seluruh
-- navbar"); migration ini hanya menyiapkan kolomnya. Tidak ada data yang diubah.
--
-- ROLLBACK:
--   begin;
--   drop index if exists public.cms_menu_items_builtin_key_uniq;
--   alter table public.cms_menu_items drop column if exists builtin_key;
--   commit;
-- =====================================================================

begin;

alter table public.cms_menu_items
  add column if not exists builtin_key text;

alter table public.cms_menu_items
  add constraint cms_menu_items_builtin_key_format
  check (builtin_key is null or (builtin_key ~ '^[a-z0-9]+([.-][a-z0-9]+)*$' and char_length(builtin_key) <= 120));

create unique index if not exists cms_menu_items_builtin_key_uniq
  on public.cms_menu_items (builtin_key)
  where builtin_key is not null;

commit;
