"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import { RichTextEditor } from "@/components/admin/rich-text-editor";
import { cmsAdminApi, cmsErrorMessage } from "@/lib/cms-admin-api";
// Gaya toolbar/area RichTextEditor (kelas bt-*) ada di file ini.
import "@/components/admin/berita-terkini/berita-admin.css";

// Pencatat URL gambar: blok hanya menyimpan imagePath (path di Storage); URL untuk pratinjau dibentuk
// SERVER saat memuat halaman atau mengunggah. Daftar ini mengingat pasangan path -> URL selama sesi edit.
export interface ImageUrlRegistry {
  get(path: string): string | null;
  remember(path: string, url: string): void;
}

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

// ---------- Kolom unggah gambar ----------
export function ImageUploadField({
  value,
  onChange,
  pageId,
  images,
  readOnly,
}: {
  value: string;
  onChange: (path: string) => void;
  pageId: string;
  images: ImageUrlRegistry;
  readOnly?: boolean;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUrl = value ? images.get(value) : null;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Format gambar harus JPEG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Ukuran gambar maksimal 5 MB.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await cmsAdminApi.uploadImage(pageId, file);
      images.remember(result.imagePath, result.imageUrl);
      onChange(result.imagePath);
    } catch (err) {
      setError(cmsErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cms-image-field">
      {value ? (
        <div className="cms-image-preview">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="Pratinjau gambar terpilih" src={previewUrl} />
          ) : (
            <span>Gambar terpasang</span>
          )}
        </div>
      ) : (
        <p className="cms-image-empty">Belum ada gambar.</p>
      )}
      <input
        accept={ACCEPTED_TYPES.join(",")}
        className="cms-visually-hidden"
        disabled={busy || readOnly}
        id={inputId}
        onChange={handleFile}
        ref={inputRef}
        type="file"
      />
      <div className="cms-image-actions">
        <button className="aa-btn aa-btn-sm" disabled={busy || readOnly} onClick={() => inputRef.current?.click()} type="button">
          {busy ? "Mengunggah..." : value ? "Ganti gambar" : "Pilih gambar"}
        </button>
        {value && (
          <button className="aa-btn aa-btn-sm" disabled={busy || readOnly} onClick={() => onChange("")} type="button">
            Hapus gambar
          </button>
        )}
      </div>
      <small className="cms-field-hint">JPEG, PNG, atau WebP, maksimal 5 MB.</small>
      {error && (
        <p className="aa-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// ---------- Kolom teks kaya ----------
// RichTextEditor bersifat uncontrolled (isi awal dipasang sekali), sama seperti di modul berita/pengumuman.
// Konsekuensi: undo/redo editor halaman tidak memutar balik teks di dalam kolom ini; undo bawaan browser
// (Ctrl+Z) di dalam kolom teks tetap berfungsi.
export function RichTextField({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (html: string) => void;
  readOnly?: boolean;
}) {
  const labelId = useId();
  return (
    <div className="cms-richtext-field">
      <span className="cms-field-hint" id={labelId}>
        Gunakan tombol di atas kolom untuk judul, daftar, dan tautan.
      </span>
      <RichTextEditor disabled={Boolean(readOnly)} initialHtml={value ?? ""} labelledBy={labelId} onChange={onChange} />
    </div>
  );
}
