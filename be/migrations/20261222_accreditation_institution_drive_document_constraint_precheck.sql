-- Hanya SELECT. Jalankan sebelum & sesudah migrasi.
select conname, pg_get_constraintdef(oid) as definisi
  from pg_constraint
 where conrelid = 'public.accreditation_institutions'::regclass and contype = 'c'
 order by conname;

-- Baris yang melanggar aturan baru (harus 0 baris). Bila kolom document_drive_file_id belum ada,
-- query ini gagal, itu normal sebelum migrasi pertama.
select id, document_path is not null as ada_path, document_drive_file_id is not null as ada_drive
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
 )
 order by id;
