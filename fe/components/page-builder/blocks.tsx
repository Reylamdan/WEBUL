import Link from "next/link";
import type { ReactNode } from "react";
import type {
  CmsBannerProps,
  CmsButtonProps,
  CmsFaqProps,
  CmsGalleryProps,
  CmsHeadingProps,
  CmsHeroProps,
  CmsImageProps,
  CmsImageTextProps,
  CmsInfoCardProps,
  CmsParagraphProps,
  CmsRichTextProps,
  CmsSectionProps,
  CmsSpacerProps,
  CmsThreeColumnsProps,
  CmsTwoColumnsProps,
  CmsVideoProps,
} from "@/lib/cms-api";
import { parseYouTubeId, youTubeEmbedUrl } from "@/lib/cms-video";

// Komponen blok halaman kustom. Semua berupa Server Component (tanpa JavaScript tambahan di browser).
// Data sudah divalidasi dan disanitasi backend; komponen di sini hanya menampilkan.

const EXTERNAL = /^https?:\/\//i;
const CONTACT = /^(mailto|tel):/i;

// Path internal memakai next/link; https:// dibuka di tab baru; mailto:/tel: apa adanya.
function SmartLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  if (EXTERNAL.test(href)) {
    return (
      <a className={className} href={href} rel="noopener noreferrer" target="_blank">
        {children}
      </a>
    );
  }
  if (CONTACT.test(href)) {
    return (
      <a className={className} href={href}>
        {children}
      </a>
    );
  }
  return (
    <Link className={className} href={href}>
      {children}
    </Link>
  );
}

export function HeroBlock({ title, subtitle, imageUrl, buttonLabel, buttonHref, asHeading }: CmsHeroProps & { asHeading: boolean }) {
  const Heading = asHeading ? "h1" : "h2";
  return (
    <section className={`pb-hero${imageUrl ? " pb-hero-has-media" : ""}`}>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" className="pb-hero-media" decoding="async" loading="eager" src={imageUrl} />
      )}
      <div className="pb-container pb-hero-inner">
        <Heading className="pb-hero-title">{title}</Heading>
        {subtitle && <p className="pb-hero-subtitle">{subtitle}</p>}
        {buttonLabel && buttonHref && (
          <SmartLink className="pb-button pb-button-light" href={buttonHref}>
            {buttonLabel}
          </SmartLink>
        )}
      </div>
    </section>
  );
}

export function RichTextBlock({ html }: CmsRichTextProps) {
  if (!html) return null;
  return (
    <section className="pb-section">
      <div className="pb-container">
        <div
          className="pb-richtext"
          // Sudah disanitasi backend (sanitize-html, daftar tag/atribut terbatas) sebelum disimpan.
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </section>
  );
}

export function ImageBlock({ imageUrl, alt, caption, size = "full", align = "center" }: CmsImageProps) {
  if (!imageUrl) return null;
  return (
    <section className="pb-section">
      <div className="pb-container">
        <figure className={`pb-figure pb-figure-${size} pb-figure-align-${align}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img alt={alt} className="pb-figure-image" decoding="async" loading="lazy" src={imageUrl} />
          {caption && <figcaption className="pb-figure-caption">{caption}</figcaption>}
        </figure>
      </div>
    </section>
  );
}

export function ButtonBlock({ label, href, variant, align }: CmsButtonProps) {
  if (!label || !href) return null;
  return (
    <section className="pb-section pb-section-tight">
      <div className={`pb-container pb-button-row pb-align-${align}`}>
        <SmartLink className={`pb-button ${variant === "secondary" ? "pb-button-secondary" : "pb-button-primary"}`} href={href}>
          {label}
        </SmartLink>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------
// Komponen v2. Komponen layout menerima isi slot sebagai ReactNode: di halaman publik berupa hasil
// PageRenderer, di editor berupa area drop Puck. Dengan begitu tampilan editor = tampilan publik.
// ---------------------------------------------------------------------

export function HeadingBlock({ text, level, align, tone }: CmsHeadingProps) {
  if (!text) return null;
  const Tag = level === "h3" || level === "h4" ? level : "h2";
  return (
    <section className="pb-section pb-section-tight">
      <div className="pb-container">
        <Tag className={`pb-heading pb-heading-${Tag} pb-text-${align} pb-tone-${tone}`}>{text}</Tag>
      </div>
    </section>
  );
}

export function ParagraphBlock({ text, size, align, tone }: CmsParagraphProps) {
  if (!text) return null;
  return (
    <section className="pb-section pb-section-tight">
      <div className="pb-container">
        {/* Teks polos; baris baru dipertahankan lewat CSS (white-space: pre-line). */}
        <p className={`pb-paragraph pb-paragraph-${size} pb-text-${align} pb-tone-${tone}`}>{text}</p>
      </div>
    </section>
  );
}

export function BannerBlock({ tone, title, text, linkLabel, linkHref }: CmsBannerProps) {
  if (!text) return null;
  return (
    <section className="pb-section pb-section-tight">
      <div className="pb-container">
        <div className={`pb-banner pb-banner-${tone}`} role="note">
          <div className="pb-banner-body">
            {title && <strong className="pb-banner-title">{title}</strong>}
            <p className="pb-banner-text">{text}</p>
          </div>
          {linkLabel && linkHref && (
            <SmartLink className="pb-banner-link" href={linkHref}>
              {linkLabel}
            </SmartLink>
          )}
        </div>
      </div>
    </section>
  );
}

export function ImageTextBlock({ imageUrl, alt, title, text, imageSide, buttonLabel, buttonHref }: CmsImageTextProps) {
  if (!imageUrl) return null;
  return (
    <section className="pb-section">
      <div className={`pb-container pb-imagetext pb-imagetext-${imageSide}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={alt} className="pb-imagetext-image" decoding="async" loading="lazy" src={imageUrl} />
        <div className="pb-imagetext-body">
          {title && <h3 className="pb-imagetext-title">{title}</h3>}
          {text && <p className="pb-imagetext-text">{text}</p>}
          {buttonLabel && buttonHref && (
            <SmartLink className="pb-button pb-button-primary" href={buttonHref}>
              {buttonLabel}
            </SmartLink>
          )}
        </div>
      </div>
    </section>
  );
}

export function InfoCardBlock({ title, text, tone, linkLabel, linkHref }: CmsInfoCardProps) {
  if (!title) return null;
  return (
    <section className="pb-section pb-section-tight">
      <div className="pb-container">
        <article className={`pb-card pb-card-${tone}`}>
          <h3 className="pb-card-title">{title}</h3>
          {text && <p className="pb-card-text">{text}</p>}
          {linkLabel && linkHref && (
            <SmartLink className="pb-card-link" href={linkHref}>
              {linkLabel}
            </SmartLink>
          )}
        </article>
      </div>
    </section>
  );
}

export function FaqBlock({ title, items }: CmsFaqProps) {
  const valid = items.filter((item) => item.question && item.answer);
  if (valid.length === 0) return null;
  return (
    <section className="pb-section">
      <div className="pb-container">
        {title && <h2 className="pb-heading pb-heading-h2 pb-faq-title">{title}</h2>}
        <div className="pb-faq">
          {valid.map((item, index) => (
            <details className="pb-faq-item" key={index}>
              <summary className="pb-faq-question">{item.question}</summary>
              <p className="pb-faq-answer">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function GalleryBlock({ columns, items }: CmsGalleryProps) {
  const valid = items.filter((item) => item.imageUrl);
  if (valid.length === 0) return null;
  return (
    <section className="pb-section">
      <div className="pb-container">
        <ul className={`pb-gallery pb-gallery-${columns}`}>
          {valid.map((item, index) => (
            <li className="pb-gallery-item" key={`${item.imagePath}:${index}`}>
              <a className="pb-gallery-link" href={item.imageUrl ?? undefined} rel="noopener noreferrer" target="_blank">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img alt={item.alt} className="pb-gallery-image" decoding="async" loading="lazy" src={item.imageUrl ?? undefined} />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function VideoBlock({ url, title, caption, placeholder = false }: CmsVideoProps & { placeholder?: boolean }) {
  const id = parseYouTubeId(url);
  if (!id) return null;
  return (
    <section className="pb-section">
      <div className="pb-container">
        <figure className="pb-video">
          <div className="pb-video-frame">
            {placeholder ? (
              // Di editor video tidak diputar (iframe mengganggu seret-dan-lepas); tampil sebagai penanda.
              <div className="pb-video-placeholder">
                <strong>{title || "Video YouTube"}</strong>
                <span>Video tampil dan dapat diputar di halaman publik.</span>
              </div>
            ) : (
              <iframe
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                className="pb-video-iframe"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                src={youTubeEmbedUrl(id)}
                title={title}
              />
            )}
          </div>
          {caption && <figcaption className="pb-figure-caption">{caption}</figcaption>}
        </figure>
      </div>
    </section>
  );
}

export function SpacerBlock({ size }: CmsSpacerProps) {
  return <div aria-hidden="true" className={`pb-spacer pb-spacer-${size}`} />;
}

// ---- Layout ----
export function SectionBlock({ background, paddingY, width, align, content }: Omit<CmsSectionProps, "content"> & { content: ReactNode }) {
  return (
    <section className={`pb-band pb-band-${background} pb-pad-${paddingY}`}>
      <div className={`pb-container pb-layout pb-width-${width} pb-text-${align}`}>{content}</div>
    </section>
  );
}

export function TwoColumnsBlock({
  ratio,
  gap,
  valign,
  left,
  right,
}: Omit<CmsTwoColumnsProps, "left" | "right"> & { left: ReactNode; right: ReactNode }) {
  return (
    <section className="pb-section">
      <div className={`pb-container pb-layout pb-columns pb-cols-2 pb-ratio-${ratio} pb-gap-${gap} pb-valign-${valign}`}>
        <div className="pb-col">{left}</div>
        <div className="pb-col">{right}</div>
      </div>
    </section>
  );
}

export function ThreeColumnsBlock({
  gap,
  valign,
  col1,
  col2,
  col3,
}: Omit<CmsThreeColumnsProps, "col1" | "col2" | "col3"> & { col1: ReactNode; col2: ReactNode; col3: ReactNode }) {
  return (
    <section className="pb-section">
      <div className={`pb-container pb-layout pb-columns pb-cols-3 pb-gap-${gap} pb-valign-${valign}`}>
        <div className="pb-col">{col1}</div>
        <div className="pb-col">{col2}</div>
        <div className="pb-col">{col3}</div>
      </div>
    </section>
  );
}
