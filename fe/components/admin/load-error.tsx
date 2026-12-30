"use client";

export function LoadError({ retry }: { retry?: () => void }) {
  return (
    <div className="aa-error" role="alert">
      <p>Data tidak dapat ditampilkan. Server belum merespons atau data yang diterima tidak lengkap.</p>
      <button type="button" className="aa-btn" onClick={retry ?? (() => window.location.reload())}>Coba lagi</button>
    </div>
  );
}
