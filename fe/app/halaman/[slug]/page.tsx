import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageRenderer } from "@/components/page-builder/page-renderer";
import { getPublishedPage } from "@/lib/cms-server";
import "@/components/page-builder/page-builder.css";

// Halaman kustom buatan admin utama (CMS). Isi diambil dari backend pada SETIAP request, jadi
// perubahan yang baru dipublikasikan langsung terlihat. Dengan Cache Components, params dan data
// tidak ter-cache sehingga dibaca di dalam <Suspense> (cangkang halaman tampil lebih dulu).

type PageProps = { params: Promise<{ slug: string }> };

// Slug halaman kustom tidak diketahui saat build, sedangkan header/footer di root layout memakai
// usePathname() yang butuh alamat lengkap. Rute ini sengaja dirender saat request (diizinkan memblokir)
// dan tidak dibuat sebagai cangkang statis. Konsekuensinya tidak mengubah isi atau SEO halaman.
export const instant = false;

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPublishedPage(slug);

  if (!page) {
    return { title: "Halaman tidak ditemukan — Universitas LIA", robots: { index: false, follow: false } };
  }

  return {
    title: `${page.title} — Universitas LIA`,
    description: page.description || undefined,
    openGraph: {
      title: page.title,
      description: page.description || undefined,
      type: "article",
    },
  };
}

async function PageContent({ params }: PageProps) {
  const { slug } = await params;
  const page = await getPublishedPage(slug);
  if (!page) notFound();

  // Judul halaman menjadi <h1>. Bila blok pertama adalah hero, hero itulah yang memakai <h1>.
  const startsWithHero = page.blocks[0]?.type === "hero";

  return (
    <main className="pb-page">
      {!startsWithHero && (
        <header className="pb-container pb-page-header">
          <h1 className="pb-page-title">{page.title}</h1>
          {page.description && <p className="pb-page-description">{page.description}</p>}
        </header>
      )}
      <PageRenderer blocks={page.blocks} />
    </main>
  );
}

function PageSkeleton() {
  return (
    <main aria-busy="true" className="pb-page pb-skeleton">
      <div className="pb-container pb-page-header">
        <div className="pb-skeleton-bar" style={{ width: "40%", height: 34 }} />
        <div className="pb-skeleton-bar" style={{ width: "70%" }} />
        <div className="pb-skeleton-bar" style={{ width: "60%" }} />
      </div>
    </main>
  );
}

export default function CmsPage({ params }: PageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent params={params} />
    </Suspense>
  );
}
