-- =====================================================================
-- CMS halaman kustom + menu dinamis (tahap 2: halaman, versi, menu)
-- =====================================================================
-- Hanya MENAMBAH 3 tabel baru. Tidak mengubah tabel/kolom/data yang sudah ada.
-- Syarat: tabel public.admins sudah ada (dipakai sebagai referensi penulis).
--
-- URUTAN PEMASANGAN: jalankan di project STAGING dulu, uji, baru di produksi.
-- File ini sengaja memakai "create table" polos (BUKAN "if not exists"): bila nama tabel
-- ternyata sudah dipakai, perintah gagal dengan jelas dan seluruh transaksi dibatalkan,
-- bukan diam-diam melewati tabel yang salah.
--
-- Setelah dijalankan, verifikasi dengan:
--   supabase/checks/20261212_verify_cms_privileges.sql   (READ-ONLY)
--
-- ROLLBACK (hapus 3 tabel baru; data CMS ikut hilang, tabel lain tidak tersentuh):
--   begin;
--   drop table if exists public.cms_menu_items;
--   drop table if exists public.cms_page_versions;
--   drop table if exists public.cms_pages;
--   commit;
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) cms_pages: halaman. draft = yang diedit admin, published = yang dilihat pengunjung.
--    Keduanya objek JSON { title, description, blocks:[...] }.
-- ---------------------------------------------------------------------
create table public.cms_pages (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null,
  status           text not null default 'draft',
  title            text not null,
  draft            jsonb not null,
  published        jsonb,
  draft_updated_at timestamptz not null default now(),
  published_at     timestamptz,
  published_by     uuid references public.admins (id) on delete set null,
  created_by       uuid references public.admins (id) on delete set null,
  updated_by       uuid references public.admins (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint cms_pages_slug_key unique (slug),
  constraint cms_pages_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 100),
  constraint cms_pages_status_check check (status in ('draft', 'published')),
  constraint cms_pages_title_length check (char_length(title) between 1 and 200),
  constraint cms_pages_draft_is_object check (jsonb_typeof(draft) = 'object'),
  constraint cms_pages_published_is_object check (published is null or jsonb_typeof(published) = 'object'),
  -- Pengaman terakhir; batas utama (500 KB) ditegakkan aplikasi.
  constraint cms_pages_draft_size check (octet_length(draft::text) <= 700000),
  constraint cms_pages_published_size check (published is null or octet_length(published::text) <= 700000),
  -- Halaman berstatus published wajib punya isi terbit dan waktu terbit.
  constraint cms_pages_published_state check (status <> 'published' or (published is not null and published_at is not null))
);

create index cms_pages_status_updated_idx on public.cms_pages (status, updated_at desc);

-- ---------------------------------------------------------------------
-- 2) cms_page_versions: riwayat hasil publish (snapshot), dipakai untuk restore.
-- ---------------------------------------------------------------------
create table public.cms_page_versions (
  id         uuid primary key default gen_random_uuid(),
  page_id    uuid not null references public.cms_pages (id) on delete cascade,
  version_no integer not null,
  content    jsonb not null,
  note       text,
  created_by uuid references public.admins (id) on delete set null,
  created_at timestamptz not null default now(),

  constraint cms_page_versions_page_version_key unique (page_id, version_no),
  constraint cms_page_versions_version_positive check (version_no >= 1),
  constraint cms_page_versions_content_is_object check (jsonb_typeof(content) = 'object'),
  constraint cms_page_versions_content_size check (octet_length(content::text) <= 700000),
  constraint cms_page_versions_note_length check (note is null or char_length(note) <= 200)
);

-- ---------------------------------------------------------------------
-- 3) cms_menu_items: menu navbar dinamis.
--    Tujuan tautan: page_id (halaman CMS) ATAU href (path internal / https), atau keduanya kosong
--    (induk dropdown). Posisi: tingkat atas, di bawah item dinamis lain (parent_id), atau di dalam
--    dropdown menu bawaan frontend (static_parent_id, mis. 'profil'). Kedalaman maks (3) dan
--    daftar id statis yang sah dicek aplikasi.
-- ---------------------------------------------------------------------
create table public.cms_menu_items (
  id               uuid primary key default gen_random_uuid(),
  label            text not null,
  page_id          uuid references public.cms_pages (id) on delete cascade,
  href             text,
  parent_id        uuid references public.cms_menu_items (id) on delete cascade,
  static_parent_id text,
  sort_order       integer not null default 0,
  is_visible       boolean not null default true,
  open_new_tab     boolean not null default false,
  created_by       uuid references public.admins (id) on delete set null,
  updated_by       uuid references public.admins (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  constraint cms_menu_items_label_length check (char_length(label) between 1 and 80),
  constraint cms_menu_items_target_exclusive check (page_id is null or href is null),
  -- href: "/" atau "/path" (BUKAN "//host" atau "/\host"), atau "https://...". Tanpa spasi/karakter kontrol.
  constraint cms_menu_items_href_format check (
    href is null or (
      char_length(href) <= 500
      and href !~ '[[:space:][:cntrl:]]'
      and position(E'\\' in href) = 0
      and (href ~ '^/([^/].*)?$' or href ~ '^https://.+$')
    )
  ),
  constraint cms_menu_items_parent_exclusive check (parent_id is null or static_parent_id is null),
  constraint cms_menu_items_not_self_parent check (parent_id is null or parent_id <> id),
  constraint cms_menu_items_static_parent_format check (static_parent_id is null or static_parent_id ~ '^[a-z0-9-]{1,40}$'),
  constraint cms_menu_items_sort_order_range check (sort_order between 0 and 100000)
);

create index cms_menu_items_parent_sort_idx on public.cms_menu_items (parent_id, sort_order);
create index cms_menu_items_static_parent_idx on public.cms_menu_items (static_parent_id) where static_parent_id is not null;
create index cms_menu_items_page_idx on public.cms_menu_items (page_id) where page_id is not null;

-- ---------------------------------------------------------------------
-- 4) Keamanan: RLS aktif, tanpa policy untuk anon/authenticated. Hanya backend (service_role,
--    yang melewati RLS) yang mengakses tabel ini. Hak akses anon/authenticated dicabut juga.
-- ---------------------------------------------------------------------
alter table public.cms_pages enable row level security;
alter table public.cms_page_versions enable row level security;
alter table public.cms_menu_items enable row level security;

revoke all on table public.cms_pages from anon, authenticated;
revoke all on table public.cms_page_versions from anon, authenticated;
revoke all on table public.cms_menu_items from anon, authenticated;

commit;
