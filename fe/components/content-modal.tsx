"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "@/components/icons";

interface ContentModalProps {
  eyebrow: string;
  title: string;
  date?: string;
  onClose: () => void;
  children: ReactNode;
  variant?: "default" | "article";
}

// Jendela detail konten (berita, pengumuman). Memakai kelas .pengumuman-modal-* untuk pengumuman
// dan tata letak bacaan scroll vertikal berukuran besar untuk varian artikel/berita.
export function ContentModal({ eyebrow, title, date, onClose, children, variant = "default" }: ContentModalProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  if (variant === "article") {
    return (
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="news-modal-backdrop p-3 sm:p-6"
        onClick={onClose}
        role="dialog"
      >
        <div
          className="news-modal-box flex max-h-[92vh] w-[94vw] max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-[0_24px_48px_rgba(16,42,53,0.22)] sm:max-h-[90vh] sm:w-[92vw] sm:rounded-2xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#edf1f3] bg-white px-5 py-4 sm:px-8 sm:py-5">
            <div className="min-w-0 flex-1">
              <span className="pengumuman-card-category">{eyebrow}</span>
              <h2
                className="mt-1 mb-1.5 text-lg font-bold leading-snug text-[#17262b] sm:text-2xl sm:leading-tight"
                id={titleId}
              >
                {title}
              </h2>
              {date && (
                <span className="block text-xs font-medium text-[#64748b] sm:text-[13px]">
                  {date}
                </span>
              )}
            </div>
            <button
              aria-label="Tutup jendela modal"
              className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#e2e8ed] bg-[#f8fafc] text-[#475569] transition-colors hover:bg-[#edf2f6] hover:text-[#17262b]"
              onClick={onClose}
              ref={closeRef}
              type="button"
            >
              <Icon name="x" size={20} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8 sm:py-8">
            {children}
          </div>
          <div className="flex shrink-0 items-center justify-end border-t border-[#edf1f3] bg-[#fafbfc] px-5 py-3.5 sm:px-8 sm:py-4">
            <button
              className="cursor-pointer rounded-lg bg-[#0c2b54] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#00466e]"
              onClick={onClose}
              type="button"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div aria-labelledby={titleId} aria-modal="true" className="pengumuman-modal-backdrop" onClick={onClose} role="dialog">
      <div className="pengumuman-modal-box" onClick={(event) => event.stopPropagation()}>
        <div className="pengumuman-modal-header">
          <div>
            <span className="pengumuman-card-category">{eyebrow}</span>
            <h4 className="pengumuman-modal-title" id={titleId}>
              {title}
            </h4>
            {date && <span className="pengumuman-modal-date">{date}</span>}
          </div>
          <button aria-label="Tutup jendela modal" className="pengumuman-modal-close" onClick={onClose} ref={closeRef} type="button">
            <Icon name="x" size={18} />
          </button>
        </div>
        <div className="pengumuman-modal-body">{children}</div>
        <div className="pengumuman-modal-footer">
          <button className="pengumuman-modal-btn-close" onClick={onClose} type="button">
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
