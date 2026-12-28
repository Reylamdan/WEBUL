"use client";

import { ContentModal } from "@/components/content-modal";
import { NewsCover } from "@/components/news-cover";
import { errorMessage, formatDate, newsApi } from "@/lib/api";
import { useContentLang } from "@/lib/content-language";
import { useDetailParam } from "@/lib/use-detail-param";
import { useApi } from "@/lib/use-api";

function NewsDetail({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [lang] = useContentLang();
  const { data, error, loading } = useApi(`berita-detail:${lang}:${slug}`, () => newsApi.detail(slug));

  const meta = data
    ? [formatDate(data.publishedAt, lang), data.author?.name]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <ContentModal
      date={meta}
      eyebrow="BERITA"
      onClose={onClose}
      title={data?.title ?? (error ? "Berita tidak tersedia" : "Memuat berita...")}
      variant="article"
    >
      {loading ? (
        <div className="mx-auto w-full max-w-3xl py-6">
          <p aria-live="polite" className="text-sm text-[#5e717d] sm:text-base">
            Memuat berita...
          </p>
        </div>
      ) : error ? (
        <div className="mx-auto w-full max-w-3xl py-6">
          <p className="text-sm text-[#b91c1c] sm:text-base" role="alert">
            {errorMessage(error)}
          </p>
        </div>
      ) : data ? (
        <article className="mx-auto w-full max-w-3xl">
          <NewsCover alt={data.title} className="news-modal-cover" fallback={null} src={data.coverImageUrl} />
          {data.excerpt && (
            <p className="mb-6 border-b border-[#edf1f3] pb-5 text-base font-medium leading-relaxed text-[#1e333c] sm:text-[17px]">
              {data.excerpt}
            </p>
          )}
          {data.contentHtml && (
            <div
              className="news-modal-article"
              // Isi berita sudah disanitasi oleh backend (sanitize-html) sebelum disimpan.
              dangerouslySetInnerHTML={{ __html: data.contentHtml }}
            />
          )}
        </article>
      ) : null}
    </ContentModal>
  );
}

// Membuka detail berita bila URL memuat ?baca=<slug>. Dipasang sekali pada halaman daftar berita.
export function BeritaDetailModal() {
  const { slug, close } = useDetailParam();
  if (!slug) return null;
  return <NewsDetail key={slug} onClose={close} slug={slug} />;
}
