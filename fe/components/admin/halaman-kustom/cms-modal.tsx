"use client";

import { useEffect, useId, type ReactNode } from "react";

// Dialog kecil bergaya admin (kelas aa-modal*). Esc atau klik di luar menutup dialog.
// z-index dinaikkan (lihat halaman-kustom.css) agar berada di atas antarmuka editor.
export function CmsModal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="aa-modal-backdrop cms-modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      role="dialog"
    >
      <div className={`aa-modal${wide ? " aa-modal-large" : ""}`}>
        <header className="aa-modal-header">
          <h2 className="aa-modal-title" id={titleId}>
            {title}
          </h2>
          <button aria-label="Tutup" className="aa-modal-close" onClick={onClose} type="button">
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
