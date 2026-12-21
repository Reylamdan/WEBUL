import Link from "next/link";
import "@/components/page-builder/page-builder.css";

export default function CmsPageNotFound() {
  return (
    <main className="pb-page">
      <div className="pb-container pb-notfound">
        <h1>Halaman tidak ditemukan</h1>
        <p>Halaman yang Anda cari tidak tersedia, belum dipublikasikan, atau alamatnya telah berubah.</p>
        <Link className="pb-button pb-button-primary" href="/">
          Kembali ke beranda
        </Link>
      </div>
    </main>
  );
}
