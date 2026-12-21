// Bentuk konfigurasi footer website. Harus sama dengan skema di backend
// (be/src/validators/cmsFooterValidator.js); backend menolak yang berbeda.

export type FooterSocialPlatform = "instagram" | "youtube" | "linkedin" | "facebook" | "tiktok" | "x";
export type FooterContactType = "text" | "email" | "phone" | "whatsapp";

export interface FooterLink {
  label: string;
  href: string;
  newTab: boolean;
}

export interface FooterColumn {
  title: string;
  links: FooterLink[];
}

export interface FooterContactLine {
  type: FooterContactType;
  label: string;
  value: string;
}

export interface FooterSocial {
  platform: FooterSocialPlatform;
  url: string;
}

export interface FooterConfig {
  about: { text: string };
  social: FooterSocial[];
  columns: FooterColumn[];
  contact: { title: string; lines: FooterContactLine[] };
  bottom: { copyright: string; links: FooterLink[] };
}

// Harus sama dengan FOOTER_LIMITS di be/src/config/cms.js.
export const FOOTER_LIMITS = {
  ABOUT_MAX: 400,
  TITLE_MAX: 60,
  LINK_LABEL_MAX: 80,
  COLUMNS_MAX: 4,
  COLUMN_LINKS_MAX: 12,
  CONTACT_LABEL_MAX: 40,
  CONTACT_VALUE_MAX: 200,
  CONTACT_LINES_MAX: 8,
  COPYRIGHT_MAX: 200,
  BOTTOM_LINKS_MAX: 6,
} as const;

export const SOCIAL_PLATFORMS: ReadonlyArray<{ id: FooterSocialPlatform; label: string; glyph: string; example: string }> = [
  { id: "instagram", label: "Instagram", glyph: "ig", example: "https://www.instagram.com/akunanda" },
  { id: "youtube", label: "YouTube", glyph: "▶", example: "https://www.youtube.com/@akunanda" },
  { id: "linkedin", label: "LinkedIn", glyph: "in", example: "https://www.linkedin.com/company/akunanda" },
  { id: "facebook", label: "Facebook", glyph: "f", example: "https://www.facebook.com/akunanda" },
  { id: "tiktok", label: "TikTok", glyph: "tt", example: "https://www.tiktok.com/@akunanda" },
  { id: "x", label: "X (Twitter)", glyph: "x", example: "https://x.com/akunanda" },
];

export const CONTACT_TYPES: ReadonlyArray<{ id: FooterContactType; label: string }> = [
  { id: "text", label: "Teks biasa" },
  { id: "email", label: "Email" },
  { id: "phone", label: "Telepon" },
  { id: "whatsapp", label: "WhatsApp" },
];

// Footer bawaan website: persis isi footer sebelum bisa diatur dari admin. Dipakai bila admin belum
// pernah menyimpan, atau bila backend tidak terjangkau. Ikon media sosial sengaja kosong (sebelumnya
// hanya tautan palsu); admin mengisinya sendiri dengan akun yang sebenarnya.
export const DEFAULT_FOOTER_CONFIG: FooterConfig = {
  about: {
    text: "Universitas LIA adalah titik temu antara teknologi dan kepakaran dalam pengajaran bahasa asing.",
  },
  social: [],
  columns: [
    {
      title: "Universitas",
      links: [
        { label: "Profil Universitas", href: "/profil", newTab: false },
        { label: "LPPM", href: "/lppm", newTab: false },
        { label: "LPM", href: "/lpm", newTab: false },
        { label: "Alumni", href: "/alumni", newTab: false },
        { label: "Laporan Tahunan Rektor", href: "/laporan-tahunan-rektor", newTab: false },
      ],
    },
    {
      title: "Informasi & layanan",
      links: [
        { label: "Akademik", href: "/akademik/fakultas", newTab: false },
        { label: "Penerimaan Mahasiswa Baru", href: "/pmb", newTab: false },
        { label: "Pengunduran Diri", href: "/pengunduran-diri", newTab: false },
        { label: "SIAKAD UL", href: "/#footer", newTab: false },
        { label: "Edlink", href: "/#footer", newTab: false },
        { label: "Perpustakaan Universitas LIA", href: "/profil/unit-dan-bagian/upt-perpustakaan", newTab: false },
      ],
    },
  ],
  contact: {
    title: "Hubungi kami",
    lines: [
      { type: "text", label: "Alamat", value: "Jl. Pengadegan Timur Raya No.3" },
      { type: "email", label: "Email", value: "humas@universitaslia.ac.id" },
      { type: "whatsapp", label: "WhatsApp", value: "0858-8103-6948" },
    ],
  },
  bottom: {
    copyright: "© Universitas LIA. Seluruh hak cipta dilindungi.",
    links: [
      { label: "Kebijakan Privasi", href: "/#footer", newTab: false },
      { label: "Peta Situs", href: "/#footer", newTab: false },
    ],
  },
};

// Melengkapi bagian yang hilang (mis. data lama/rusak) agar tampilan tidak pernah error.
export function normalizeFooter(raw: unknown): FooterConfig {
  const source = (raw && typeof raw === "object" ? raw : {}) as Partial<FooterConfig>;
  const list = <T,>(value: T[] | undefined): T[] => (Array.isArray(value) ? value : []);
  return {
    about: { text: typeof source.about?.text === "string" ? source.about.text : "" },
    social: list(source.social),
    columns: list(source.columns).map((column) => ({ title: column?.title ?? "", links: list(column?.links) })),
    contact: { title: source.contact?.title ?? "", lines: list(source.contact?.lines) },
    bottom: { copyright: source.bottom?.copyright ?? "", links: list(source.bottom?.links) },
  };
}
