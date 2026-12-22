-- Dokumen akreditasi INSTITUSI pindah ke Google Drive.
-- Jalankan di Supabase SQL Editor SEBELUM men-deploy kode baru. Aman dijalankan ulang.
-- Data tidak diubah; hanya kolom (bila belum ada) dan constraint.
begin;
set local lock_timeout = '5s';

alter table public.accreditation_institutions add column if not exists document_drive_file_id text;
alter table public.accreditation_institutions add column if not exists document_md5 text;

do $$
declare
  jumlah integer;
  daftar text;
begin
  select count(*), string_agg(id::text, ', ')
    into jumlah, daftar
    from public.accreditation_institutions
   where not (
     (
       (document_path is null and document_drive_file_id is null and document_name is null
         and document_mime is null and document_size is null)
       or
       (num_nonnulls(document_path, document_drive_file_id) = 1
         and num_nonnulls(document_name, document_mime, document_size) = 3)
     )
     and (document_md5 is null or document_drive_file_id is not null)
   );
  if jumlah > 0 then
    raise exception using errcode = '23514',
      message = format('Migrasi dibatalkan: %s baris melanggar aturan dokumen (id: %s)', jumlah, daftar);
  end if;
end $$;

alter table public.accreditation_institutions drop constraint if exists acc_inst_document;
alter table public.accreditation_institutions drop constraint if exists accreditation_institutions_document_one_source;

alter table public.accreditation_institutions add constraint acc_inst_document check (
  (
    (document_path is null and document_drive_file_id is null and document_name is null
      and document_mime is null and document_size is null)
    or
    ((document_path is not null or document_drive_file_id is not null)
      and document_name is not null and document_mime is not null and document_size is not null)
  )
  and (document_md5 is null or document_drive_file_id is not null)
);
alter table public.accreditation_institutions add constraint accreditation_institutions_document_one_source check (
  num_nonnulls(document_path, document_drive_file_id) <= 1
);

do $$ begin raise notice 'OK: constraint dokumen akreditasi institusi terpasang'; end $$;

commit;
