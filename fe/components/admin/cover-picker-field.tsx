"use client";

import { useEffect, useState } from "react";

const MAX_COVER_BYTES = 5 * 1024 * 1024;

export function validateCoverImage(file: File | null): string | null {
  if (!file) return null;
  if (!/\.(jpe?g|png|webp)$/i.test(file.name)) return "Format cover harus JPG, PNG, atau WebP.";
  if (file.size > MAX_COVER_BYTES) return "Ukuran cover maksimal 5 MB.";
  return null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CoverPickerField({
  label = "Gambar Sampul / Cover (Opsional)",
  currentUrl,
  file,
  removeCurrent = false,
  onFileChange,
  onRemoveCurrentChange,
  hint = "JPG, PNG, atau WebP — maks. 5 MB (disimpan di Google Drive)",
}: {
  label?: string;
  currentUrl?: string | null;
  file: File | null;
  removeCurrent?: boolean;
  onFileChange: (file: File | null) => void;
  onRemoveCurrentChange?: (remove: boolean) => void;
  hint?: string;
}) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? (removeCurrent ? null : currentUrl ?? null);

  return (
    <div className="aa-field">
      <span>{label}</span>
      <div className="aa-image-box">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt="Pratinjau gambar sampul"
            className="aa-image-preview"
            src={shown}
            style={{ objectFit: "cover", background: "#f8fafc" }}
          />
        ) : (
          <div className="aa-image-empty">Belum ada cover</div>
        )}
        <div className="aa-image-actions">
          <input
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              onFileChange(e.target.files?.[0] || null);
              onRemoveCurrentChange?.(false);
            }}
            type="file"
          />
          <small>
            {hint}
            {file ? ` · dipilih: ${file.name} (${formatSize(file.size)})` : ""}
          </small>
          {currentUrl && !file && onRemoveCurrentChange && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, cursor: "pointer" }}>
              <input
                checked={removeCurrent}
                onChange={(e) => onRemoveCurrentChange(e.target.checked)}
                type="checkbox"
              />
              Hapus cover saat ini
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
