// Tipe data + klien BROWSER untuk halaman kustom (CMS) dan menu dinamis buatan admin utama.
// Aman diimpor dari komponen klien. Pengambilan halaman di server ada di lib/cms-server.ts.
// Bentuk data mengikuti backend: lihat be/README-CMS.md.
import { apiGet } from "@/lib/api";

// ---------------------------------------------------------------------
// Tipe data (respons publik)
// ---------------------------------------------------------------------
export type CmsHeroProps = {
  id: string;
  title: string;
  subtitle: string;
  imagePath: string;
  imageUrl: string | null;
  buttonLabel: string;
  buttonHref: string;
};

export type CmsRichTextProps = { id: string; html: string };

export type CmsAlign = "left" | "center" | "right";
export type CmsTone = "default" | "primary" | "muted";

export type CmsImageProps = {
  id: string;
  imagePath: string;
  imageUrl: string | null;
  alt: string;
  caption: string;
  // Opsional: blok gambar buatan versi lama belum punya dua kolom ini.
  size?: "full" | "large" | "medium" | "small";
  align?: CmsAlign;
};

export type CmsButtonProps = {
  id: string;
  label: string;
  href: string;
  variant: "primary" | "secondary";
  align: CmsAlign;
};

export type CmsHeadingProps = { id: string; text: string; level: "h2" | "h3" | "h4"; align: CmsAlign; tone: CmsTone };
export type CmsParagraphProps = { id: string; text: string; size: "normal" | "large"; align: CmsAlign; tone: CmsTone };
export type CmsBannerProps = {
  id: string;
  tone: "info" | "success" | "warning";
  title: string;
  text: string;
  linkLabel: string;
  linkHref: string;
};
export type CmsImageTextProps = {
  id: string;
  imagePath: string;
  imageUrl: string | null;
  alt: string;
  title: string;
  text: string;
  imageSide: "left" | "right";
  buttonLabel: string;
  buttonHref: string;
};
export type CmsInfoCardProps = {
  id: string;
  title: string;
  text: string;
  tone: "default" | "soft" | "primary";
  linkLabel: string;
  linkHref: string;
};
export type CmsFaqProps = { id: string; title: string; items: { question: string; answer: string }[] };
export type CmsGalleryItem = { imagePath: string; imageUrl?: string | null; alt: string };
export type CmsGalleryProps = { id: string; columns: "2" | "3" | "4"; items: CmsGalleryItem[] };
export type CmsVideoProps = { id: string; url: string; title: string; caption: string };
export type CmsSpacerProps = { id: string; size: "sm" | "md" | "lg" | "xl" };

export type CmsSectionProps = {
  id: string;
  background: "white" | "soft" | "primary";
  paddingY: "none" | "sm" | "md" | "lg";
  width: "narrow" | "normal" | "wide";
  align: CmsAlign;
  content: CmsBlock[];
};
export type CmsTwoColumnsProps = {
  id: string;
  ratio: "equal" | "wide-left" | "wide-right";
  gap: "sm" | "md" | "lg";
  valign: "top" | "center";
  left: CmsBlock[];
  right: CmsBlock[];
};
export type CmsThreeColumnsProps = {
  id: string;
  gap: "sm" | "md" | "lg";
  valign: "top" | "center";
  col1: CmsBlock[];
  col2: CmsBlock[];
  col3: CmsBlock[];
};

export type CmsBlock =
  | { type: "hero"; props: CmsHeroProps }
  | { type: "richText"; props: CmsRichTextProps }
  | { type: "image"; props: CmsImageProps }
  | { type: "button"; props: CmsButtonProps }
  | { type: "heading"; props: CmsHeadingProps }
  | { type: "paragraph"; props: CmsParagraphProps }
  | { type: "banner"; props: CmsBannerProps }
  | { type: "imageText"; props: CmsImageTextProps }
  | { type: "infoCard"; props: CmsInfoCardProps }
  | { type: "faq"; props: CmsFaqProps }
  | { type: "gallery"; props: CmsGalleryProps }
  | { type: "video"; props: CmsVideoProps }
  | { type: "spacer"; props: CmsSpacerProps }
  | { type: "section"; props: CmsSectionProps }
  | { type: "twoColumns"; props: CmsTwoColumnsProps }
  | { type: "threeColumns"; props: CmsThreeColumnsProps };

export type CmsPublicPage = {
  slug: string;
  title: string;
  description: string;
  blocks: CmsBlock[];
  publishedAt: string;
};

export type CmsMenuNode = {
  id: string;
  // Kunci tetap untuk item menu bawaan (mis. "profil.sejarah"); null untuk item buatan admin.
  key?: string | null;
  label: string;
  href: string | null;
  openNewTab: boolean;
  children: CmsMenuNode[];
};

export type CmsPublicMenu = {
  // true = seluruh navbar dikelola admin dan dibaca dari database (menu bawaan di kode hanya cadangan).
  managed?: boolean;
  topLevel: CmsMenuNode[];
  underStatic: Record<string, CmsMenuNode[]>;
};

// ---------------------------------------------------------------------
// Menu dinamis (dipanggil dari BROWSER; endpoint publik lewat NEXT_PUBLIC_API_URL)
// ---------------------------------------------------------------------
export function fetchCmsMenu(): Promise<CmsPublicMenu> {
  return apiGet<CmsPublicMenu>("/menu");
}

// Footer yang diatur admin. configured:false = pakai footer bawaan di kode.
export function fetchCmsFooter(): Promise<{ configured: boolean; config: unknown }> {
  return apiGet<{ configured: boolean; config: unknown }>("/footer");
}
