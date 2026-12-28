"use client";

import { useEffect, useState } from "react";
import { TracerForm } from "./tracer-form";
import { TracerStudy } from "./tracerstudy";

export function TracerStudyView() {
  const [open, setOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <section aria-label="Partisipasi Kuesioner Tracer Study" className="ts-cta-wrap">
        <div className="ts-cta-card">
          <div className="ts-cta-copy">
            <span className="ts-chip">Kuesioner Alumni</span>
            <h2>Partisipasi Tracer Study Alumni</h2>
            <p>
              Sudah lulus dari Universitas LIA? Luangkan 2 menit untuk mengisi kuesioner tracer study — bisa kirim langsung atau lewat tembakan basketball.
            </p>
          </div>
          <button
            type="button"
            className="ts-cta-btn"
            onClick={() => setOpen(true)}
          >
            Isi Tracer Study
          </button>
        </div>
      </section>

      <TracerStudy key={refreshKey} />

      {open && (
        <div
          className="tf-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="tf-modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tracer-form-modal-title"
          >
            <div className="tf-modal-header">
              <div className="tf-modal-title-wrap">
                <span className="tf-chip">Kuesioner Alumni</span>
                <h2 id="tracer-form-modal-title">Form Tracer Study Alumni</h2>
              </div>
              <button
                type="button"
                className="tf-modal-close"
                onClick={() => setOpen(false)}
                aria-label="Tutup form tracer study"
              >
                ×
              </button>
            </div>
            <div className="tf-modal-body">
              <TracerForm
                inModal
                onSubmitted={() => setRefreshKey((k) => k + 1)}
                onClose={() => setOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default TracerStudyView;
