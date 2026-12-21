-- Sesi admin yang dapat dicabut di server + jejak perubahan password.
-- ADDITIVE: hanya menambah kolom/tabel baru; tidak mengubah atau menghapus data yang ada.
-- JANGAN dijalankan otomatis ke produksi. Tinjau dulu, uji di staging, lalu jalankan manual
-- di Supabase SQL Editor SEBELUM deploy backend versi ini.
--
-- Dampak deploy: token Bearer lama (tanpa sid) tidak lagi diterima, jadi semua admin harus login ulang
-- satu kali setelah backend baru berjalan. Itu disengaja (sesi lama tidak bisa dicabut).

-- 1) Kolom tambahan pada admins ------------------------------------------------------------------
--   session_version     : dinaikkan setiap kali password diganti. Sesi yang dibuat dengan versi lama
--                         otomatis tidak berlaku (pencabutan massal yang atomik dengan penggantian hash).
--   password_changed_at : kapan hash password terakhir diganti (null = belum pernah lewat fitur ini).
--   password_changed_by : admin_utama yang melakukannya (sama dengan id sendiri bila ganti sendiri).
alter table public.admins
  add column if not exists session_version integer not null default 0,
  add column if not exists password_changed_at timestamptz,
  add column if not exists password_changed_by uuid references public.admins(id) on delete set null;

-- 2) Tabel sesi ----------------------------------------------------------------------------------
-- Satu baris per login. Cookie memuat JWT yang berisi id baris ini (klaim "sid"); backend memeriksa baris ini
-- pada SETIAP request, sehingga logout / ganti password / akun nonaktif berlaku seketika, bukan menunggu JWT kedaluwarsa.
-- Tidak ada token atau password yang disimpan di tabel ini.
create table if not exists public.admin_sessions (
  id             uuid primary key,
  admin_id       uuid not null references public.admins(id) on delete cascade,
  admin_version  integer not null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  last_seen_at   timestamptz,
  revoked_at     timestamptz,
  revoked_reason text check (revoked_reason is null or char_length(revoked_reason) <= 64),
  user_agent     text check (user_agent is null or char_length(user_agent) <= 255)
);

create index if not exists idx_admin_sessions_admin_active
  on public.admin_sessions (admin_id) where revoked_at is null;
create index if not exists idx_admin_sessions_expires_at
  on public.admin_sessions (expires_at);

-- 3) RLS: tabel ini HANYA boleh diakses backend (service_role melewati RLS). ----------------------
-- Tanpa policy sama sekali = anon/authenticated ditolak. REVOKE hanya pada TABEL BARU ini
-- (bukan REVOKE massal ke tabel lain).
alter table public.admin_sessions enable row level security;
revoke all on table public.admin_sessions from anon, authenticated;

-- 4) Pembersihan sesi kedaluwarsa (opsional; jalankan berkala secara manual atau lewat pg_cron) ------
--   delete from public.admin_sessions where expires_at < now() - interval '7 days';

-- ROLLBACK (bila perlu):
--   drop table if exists public.admin_sessions;
--   alter table public.admins drop column if exists password_changed_by,
--                             drop column if exists password_changed_at,
--                             drop column if exists session_version;
