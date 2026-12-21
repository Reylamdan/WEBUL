"use client";

import type { Config, CustomField, SlotComponent } from "@puckeditor/core";
import type { ReactNode } from "react";
import {
  BannerBlock,
  ButtonBlock,
  FaqBlock,
  GalleryBlock,
  HeadingBlock,
  HeroBlock,
  ImageBlock,
  ImageTextBlock,
  InfoCardBlock,
  ParagraphBlock,
  RichTextBlock,
  SectionBlock,
  SpacerBlock,
  ThreeColumnsBlock,
  TwoColumnsBlock,
  VideoBlock,
} from "@/components/page-builder/blocks";
import type {
  CmsBannerProps,
  CmsBlock,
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
import { parseYouTubeId } from "@/lib/cms-video";
import { ImageUploadField, RichTextField, type ImageUrlRegistry } from "./editor-fields";

// Konfigurasi editor Puck. Nama komponen = tipe blok di backend (be/src/config/cmsBlocks.js), dan
// pratinjau memakai komponen BLOK YANG SAMA dengan halaman publik, jadi yang terlihat di editor =
// yang terlihat pengunjung. Menambah blok: tambah di backend, di blocks.tsx, di page-renderer.tsx, lalu di sini.
// Admin hanya bisa memilih komponen dan nilai dari daftar ini; tidak ada kolom HTML/CSS/JavaScript bebas.

// Jenis blok yang boleh diletakkan di dalam layout. HARUS sama dengan BLOCK_PLACEMENT di backend.
const LEAF_TYPES = [
  "richText",
  "image",
  "button",
  "heading",
  "paragraph",
  "banner",
  "imageText",
  "infoCard",
  "faq",
  "gallery",
  "video",
  "spacer",
];
const COLUMN_ALLOW = LEAF_TYPES;
const SECTION_ALLOW = [...LEAF_TYPES, "twoColumns", "threeColumns"];

// Mengumpulkan pasangan imagePath -> imageUrl dari seluruh pohon blok (termasuk di dalam layout dan item galeri).
export function createImageRegistry(blocks: CmsBlock[]): ImageUrlRegistry {
  const map = new Map<string, string>();
  const visit = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      if (typeof record.imagePath === "string" && record.imagePath && typeof record.imageUrl === "string" && record.imageUrl) {
        map.set(record.imagePath, record.imageUrl);
      }
      Object.values(record).forEach(visit);
    }
  };
  visit(blocks);
  return {
    get: (path) => map.get(path) ?? null,
    remember: (path, url) => {
      map.set(path, url);
    },
  };
}

function Placeholder({ children }: { children: ReactNode }) {
  return <div className="cms-block-placeholder">{children}</div>;
}

type Option = { label: string; value: string };
const radio = (label: string, options: Option[]) => ({ type: "radio", label, options });
const select = (label: string, options: Option[]) => ({ type: "select", label, options });

const ALIGN_OPTIONS: Option[] = [
  { label: "Kiri", value: "left" },
  { label: "Tengah", value: "center" },
  { label: "Kanan", value: "right" },
];
const TONE_OPTIONS: Option[] = [
  { label: "Biasa", value: "default" },
  { label: "Biru", value: "primary" },
  { label: "Abu-abu", value: "muted" },
];
const GAP_OPTIONS: Option[] = [
  { label: "Rapat", value: "sm" },
  { label: "Sedang", value: "md" },
  { label: "Lebar", value: "lg" },
];
const VALIGN_OPTIONS: Option[] = [
  { label: "Atas", value: "top" },
  { label: "Tengah", value: "center" },
];

const LINK_LABEL = "Tautan (/halaman-lain, https://..., mailto: atau tel:)";

export function createPuckConfig({ pageId, images }: { pageId: string; images: ImageUrlRegistry }): Config {
  // imagePath adalah sumber kebenaran; imageUrl lama di props hanya dipakai bila path-nya belum dikenal.
  const urlFor = (imagePath: string, fallback: string | null | undefined) => (imagePath ? images.get(imagePath) ?? fallback ?? null : null);

  const imageField = (label: string): CustomField<string> => ({
    type: "custom",
    label,
    // Gambar dipilih/diunggah staf; AI tidak boleh mengisinya (path gambar harus hasil unggahan CMS).
    ai: { exclude: true },
    render: ({ value, onChange, readOnly }) => (
      <ImageUploadField images={images} onChange={onChange} pageId={pageId} readOnly={readOnly} value={typeof value === "string" ? value : ""} />
    ),
  });

  const richTextField: CustomField<string> = {
    type: "custom",
    label: "Isi teks",
    render: ({ value, onChange, readOnly }) => (
      <RichTextField onChange={onChange} readOnly={readOnly} value={typeof value === "string" ? value : ""} />
    ),
  };

  const components = {
    // ---------------- Tata letak ----------------
    section: {
      label: "Section (area berlatar)",
      defaultProps: { background: "white", paddingY: "md", width: "normal", align: "left", content: [] },
      fields: {
        background: radio("Latar belakang", [
          { label: "Putih", value: "white" },
          { label: "Abu muda", value: "soft" },
          { label: "Biru tua", value: "primary" },
        ]),
        paddingY: select("Jarak atas-bawah", [
          { label: "Tanpa jarak", value: "none" },
          { label: "Kecil", value: "sm" },
          { label: "Sedang", value: "md" },
          { label: "Besar", value: "lg" },
        ]),
        width: radio("Lebar isi", [
          { label: "Sempit", value: "narrow" },
          { label: "Normal", value: "normal" },
          { label: "Lebar", value: "wide" },
        ]),
        align: radio("Perataan teks", ALIGN_OPTIONS),
        content: { type: "slot", label: "Isi section", allow: SECTION_ALLOW },
      },
      render: ({ content: Content, background, paddingY, width, align }: CmsSectionProps & { content: SlotComponent }) => (
        <SectionBlock
          align={align}
          background={background}
          content={<Content className="pb-slot" minEmptyHeight={72} />}
          id=""
          paddingY={paddingY}
          width={width}
        />
      ),
    },
    twoColumns: {
      label: "Dua kolom",
      defaultProps: { ratio: "equal", gap: "md", valign: "top", left: [], right: [] },
      fields: {
        ratio: radio("Lebar kolom", [
          { label: "Sama", value: "equal" },
          { label: "Kiri lebar", value: "wide-left" },
          { label: "Kanan lebar", value: "wide-right" },
        ]),
        gap: radio("Jarak antar kolom", GAP_OPTIONS),
        valign: radio("Posisi isi", VALIGN_OPTIONS),
        left: { type: "slot", label: "Kolom kiri", allow: COLUMN_ALLOW },
        right: { type: "slot", label: "Kolom kanan", allow: COLUMN_ALLOW },
      },
      render: ({ left: Left, right: Right, ratio, gap, valign }: CmsTwoColumnsProps & { left: SlotComponent; right: SlotComponent }) => (
        <TwoColumnsBlock
          gap={gap}
          id=""
          left={<Left className="pb-slot" minEmptyHeight={72} />}
          ratio={ratio}
          right={<Right className="pb-slot" minEmptyHeight={72} />}
          valign={valign}
        />
      ),
    },
    threeColumns: {
      label: "Tiga kolom",
      defaultProps: { gap: "md", valign: "top", col1: [], col2: [], col3: [] },
      fields: {
        gap: radio("Jarak antar kolom", GAP_OPTIONS),
        valign: radio("Posisi isi", VALIGN_OPTIONS),
        col1: { type: "slot", label: "Kolom 1", allow: COLUMN_ALLOW },
        col2: { type: "slot", label: "Kolom 2", allow: COLUMN_ALLOW },
        col3: { type: "slot", label: "Kolom 3", allow: COLUMN_ALLOW },
      },
      render: ({ col1: C1, col2: C2, col3: C3, gap, valign }: CmsThreeColumnsProps & { col1: SlotComponent; col2: SlotComponent; col3: SlotComponent }) => (
        <ThreeColumnsBlock
          col1={<C1 className="pb-slot" minEmptyHeight={72} />}
          col2={<C2 className="pb-slot" minEmptyHeight={72} />}
          col3={<C3 className="pb-slot" minEmptyHeight={72} />}
          gap={gap}
          id=""
          valign={valign}
        />
      ),
    },
    spacer: {
      label: "Jarak kosong",
      defaultProps: { size: "md" },
      fields: {
        size: radio("Ukuran jarak", [
          { label: "Kecil", value: "sm" },
          { label: "Sedang", value: "md" },
          { label: "Besar", value: "lg" },
          { label: "Sangat besar", value: "xl" },
        ]),
      },
      render: (props: CmsSpacerProps) => (
        <div className="cms-spacer-editor">
          <SpacerBlock {...props} />
        </div>
      ),
    },

    // ---------------- Teks ----------------
    heading: {
      label: "Judul",
      defaultProps: { text: "Judul bagian", level: "h2", align: "left", tone: "default" },
      fields: {
        text: { type: "text", label: "Teks judul" },
        level: radio("Ukuran judul", [
          { label: "Besar", value: "h2" },
          { label: "Sedang", value: "h3" },
          { label: "Kecil", value: "h4" },
        ]),
        align: radio("Perataan", ALIGN_OPTIONS),
        tone: radio("Warna", TONE_OPTIONS),
      },
      render: (props: CmsHeadingProps) => (props.text ? <HeadingBlock {...props} /> : <Placeholder>Judul kosong. Isi di panel kanan.</Placeholder>),
    },
    paragraph: {
      label: "Paragraf",
      defaultProps: { text: "Tulis paragraf di sini.", size: "normal", align: "left", tone: "default" },
      fields: {
        text: { type: "textarea", label: "Teks paragraf" },
        size: radio("Ukuran teks", [
          { label: "Normal", value: "normal" },
          { label: "Besar", value: "large" },
        ]),
        align: radio("Perataan", ALIGN_OPTIONS),
        tone: radio("Warna", TONE_OPTIONS),
      },
      render: (props: CmsParagraphProps) => (props.text ? <ParagraphBlock {...props} /> : <Placeholder>Paragraf kosong. Isi di panel kanan.</Placeholder>),
    },
    richText: {
      label: "Teks kaya (judul, daftar, tautan)",
      // Butuh unggahan/isi manual (gambar, video, HTML teks kaya): tidak ditawarkan ke AI agar halaman hasil AI
      // selalu lengkap dan bisa diterbitkan.
      ai: { exclude: true },
      defaultProps: { html: "<p>Ketik isi teks di sini.</p>" },
      fields: { html: richTextField },
      render: (props: CmsRichTextProps) =>
        props.html ? <RichTextBlock {...props} /> : <Placeholder>Teks kosong. Isi di panel kanan.</Placeholder>,
    },
    banner: {
      label: "Pengumuman singkat",
      defaultProps: { tone: "info", title: "", text: "Tulis pengumuman singkat di sini.", linkLabel: "", linkHref: "" },
      fields: {
        tone: radio("Jenis", [
          { label: "Informasi", value: "info" },
          { label: "Berhasil", value: "success" },
          { label: "Perhatian", value: "warning" },
        ]),
        title: { type: "text", label: "Judul (opsional)" },
        text: { type: "textarea", label: "Isi pengumuman" },
        linkLabel: { type: "text", label: "Teks tautan (opsional)" },
        linkHref: { type: "text", label: LINK_LABEL },
      },
      render: (props: CmsBannerProps) => (props.text ? <BannerBlock {...props} /> : <Placeholder>Isi pengumuman di panel kanan.</Placeholder>),
    },

    // ---------------- Media ----------------
    hero: {
      label: "Hero (banner utama)",
      defaultProps: { title: "Judul halaman", subtitle: "", imagePath: "", buttonLabel: "", buttonHref: "" },
      fields: {
        title: { type: "text", label: "Judul" },
        subtitle: { type: "textarea", label: "Subjudul (opsional)" },
        imagePath: imageField("Gambar latar (opsional)"),
        buttonLabel: { type: "text", label: "Teks tombol (opsional)" },
        buttonHref: { type: "text", label: LINK_LABEL },
      },
      render: (props: CmsHeroProps) => (
        <HeroBlock {...props} asHeading={false} imageUrl={urlFor(props.imagePath, props.imageUrl)} />
      ),
    },
    image: {
      label: "Gambar",
      // Butuh unggahan/isi manual (gambar, video, HTML teks kaya): tidak ditawarkan ke AI agar halaman hasil AI
      // selalu lengkap dan bisa diterbitkan.
      ai: { exclude: true },
      defaultProps: { imagePath: "", alt: "", caption: "", size: "full", align: "center" },
      fields: {
        imagePath: imageField("Gambar"),
        alt: { type: "text", label: "Teks alternatif (deskripsi gambar, wajib)" },
        caption: { type: "text", label: "Keterangan (opsional)" },
        size: radio("Ukuran", [
          { label: "Penuh", value: "full" },
          { label: "Besar", value: "large" },
          { label: "Sedang", value: "medium" },
          { label: "Kecil", value: "small" },
        ]),
        align: radio("Perataan", ALIGN_OPTIONS),
      },
      render: (props: CmsImageProps) => {
        const imageUrl = urlFor(props.imagePath, props.imageUrl);
        return imageUrl ? <ImageBlock {...props} imageUrl={imageUrl} /> : <Placeholder>Pilih gambar di panel kanan.</Placeholder>;
      },
    },
    imageText: {
      label: "Gambar dengan deskripsi",
      // Butuh unggahan/isi manual (gambar, video, HTML teks kaya): tidak ditawarkan ke AI agar halaman hasil AI
      // selalu lengkap dan bisa diterbitkan.
      ai: { exclude: true },
      defaultProps: { imagePath: "", alt: "", title: "Judul", text: "", imageSide: "left", buttonLabel: "", buttonHref: "" },
      fields: {
        imagePath: imageField("Gambar"),
        alt: { type: "text", label: "Teks alternatif (deskripsi gambar, wajib)" },
        title: { type: "text", label: "Judul" },
        text: { type: "textarea", label: "Deskripsi" },
        imageSide: radio("Posisi gambar", [
          { label: "Kiri", value: "left" },
          { label: "Kanan", value: "right" },
        ]),
        buttonLabel: { type: "text", label: "Teks tombol (opsional)" },
        buttonHref: { type: "text", label: LINK_LABEL },
      },
      render: (props: CmsImageTextProps) => {
        const imageUrl = urlFor(props.imagePath, props.imageUrl);
        return imageUrl ? <ImageTextBlock {...props} imageUrl={imageUrl} /> : <Placeholder>Pilih gambar di panel kanan.</Placeholder>;
      },
    },
    gallery: {
      label: "Galeri gambar",
      // Butuh unggahan/isi manual (gambar, video, HTML teks kaya): tidak ditawarkan ke AI agar halaman hasil AI
      // selalu lengkap dan bisa diterbitkan.
      ai: { exclude: true },
      defaultProps: { columns: "3", items: [] },
      fields: {
        columns: radio("Jumlah kolom", [
          { label: "2", value: "2" },
          { label: "3", value: "3" },
          { label: "4", value: "4" },
        ]),
        items: {
          type: "array",
          label: "Gambar (maks. 24)",
          max: 24,
          defaultItemProps: { imagePath: "", alt: "" },
          getItemSummary: (item: { alt?: string }, index?: number) => item.alt || `Gambar ${(index ?? 0) + 1}`,
          arrayFields: {
            imagePath: imageField("Gambar"),
            alt: { type: "text", label: "Teks alternatif (wajib)" },
          },
        },
      },
      render: (props: CmsGalleryProps) => {
        const items = props.items.map((item) => ({ ...item, imageUrl: urlFor(item.imagePath, item.imageUrl) }));
        return items.some((item) => item.imageUrl) ? (
          <GalleryBlock {...props} items={items} />
        ) : (
          <Placeholder>Tambahkan gambar galeri di panel kanan.</Placeholder>
        );
      },
    },
    video: {
      label: "Video YouTube",
      // Butuh unggahan/isi manual (gambar, video, HTML teks kaya): tidak ditawarkan ke AI agar halaman hasil AI
      // selalu lengkap dan bisa diterbitkan.
      ai: { exclude: true },
      defaultProps: { url: "", title: "", caption: "" },
      fields: {
        url: { type: "text", label: "Tautan YouTube (https://www.youtube.com/watch?v=... atau https://youtu.be/...)" },
        title: { type: "text", label: "Judul video (wajib, untuk aksesibilitas)" },
        caption: { type: "text", label: "Keterangan (opsional)" },
      },
      render: (props: CmsVideoProps) =>
        parseYouTubeId(props.url) ? (
          <VideoBlock {...props} placeholder />
        ) : (
          <Placeholder>Tempel tautan YouTube yang valid di panel kanan.</Placeholder>
        ),
    },

    // ---------------- Informasi & aksi ----------------
    button: {
      label: "Tombol",
      defaultProps: { label: "Selengkapnya", href: "/", variant: "primary", align: "left" },
      fields: {
        label: { type: "text", label: "Teks tombol" },
        href: { type: "text", label: LINK_LABEL },
        variant: radio("Gaya", [
          { label: "Utama (biru)", value: "primary" },
          { label: "Sekunder (garis)", value: "secondary" },
        ]),
        align: radio("Perataan", ALIGN_OPTIONS),
      },
      render: (props: CmsButtonProps) =>
        props.label && props.href ? <ButtonBlock {...props} /> : <Placeholder>Isi teks dan tautan tombol di panel kanan.</Placeholder>,
    },
    infoCard: {
      label: "Kartu informasi",
      defaultProps: { title: "Judul kartu", text: "", tone: "default", linkLabel: "", linkHref: "" },
      fields: {
        title: { type: "text", label: "Judul kartu" },
        text: { type: "textarea", label: "Isi kartu" },
        tone: radio("Gaya", [
          { label: "Putih", value: "default" },
          { label: "Abu muda", value: "soft" },
          { label: "Biru tua", value: "primary" },
        ]),
        linkLabel: { type: "text", label: "Teks tautan (opsional)" },
        linkHref: { type: "text", label: LINK_LABEL },
      },
      render: (props: CmsInfoCardProps) => (props.title ? <InfoCardBlock {...props} /> : <Placeholder>Isi judul kartu di panel kanan.</Placeholder>),
    },
    faq: {
      label: "FAQ (tanya jawab)",
      defaultProps: { title: "Pertanyaan yang sering diajukan", items: [{ question: "Pertanyaan?", answer: "Jawaban." }] },
      fields: {
        title: { type: "text", label: "Judul FAQ (opsional)" },
        items: {
          type: "array",
          label: "Daftar pertanyaan (maks. 30)",
          max: 30,
          defaultItemProps: { question: "", answer: "" },
          getItemSummary: (item: { question?: string }, index?: number) => item.question || `Pertanyaan ${(index ?? 0) + 1}`,
          arrayFields: {
            question: { type: "text", label: "Pertanyaan" },
            answer: { type: "textarea", label: "Jawaban" },
          },
        },
      },
      render: (props: CmsFaqProps) =>
        props.items.some((item) => item.question && item.answer) ? (
          <FaqBlock {...props} />
        ) : (
          <Placeholder>Isi pertanyaan dan jawaban di panel kanan.</Placeholder>
        ),
    },
  };

  // Pengelompokan di panel kiri supaya staf tidak menghadapi daftar panjang.
  const categories = {
    layout: { title: "Tata letak", components: ["section", "twoColumns", "threeColumns", "spacer"], defaultExpanded: true },
    teks: { title: "Teks", components: ["heading", "paragraph", "richText", "banner"], defaultExpanded: true },
    media: { title: "Gambar & video", components: ["hero", "image", "imageText", "gallery", "video"], defaultExpanded: true },
    info: { title: "Informasi & aksi", components: ["infoCard", "faq", "button"], defaultExpanded: true },
  };

  // Judul/deskripsi/alamat dikelola lewat dialog "Pengaturan", jadi panel "Page" bawaan Puck dikosongkan.
  const root = { fields: {}, render: ({ children }: { children: ReactNode }) => <>{children}</> };

  return { components, categories, root } as unknown as Config;
}

// ---------- Konversi data backend <-> Puck ----------
// Bentuk blok backend SAMA dengan ComponentData Puck ({ type, props: { id, ... } }); blok di dalam layout
// (slot) berupa daftar blok yang sama di dalam props.
export function toPuckData(blocks: CmsBlock[]) {
  return { root: { props: {} }, content: blocks.map((block) => ({ type: block.type, props: { ...block.props } })) };
}

type PuckItem = { type: string; props: Record<string, unknown> };
const isBlockLike = (value: unknown): value is PuckItem =>
  Boolean(value) &&
  typeof value === "object" &&
  typeof (value as PuckItem).type === "string" &&
  Boolean((value as PuckItem).props) &&
  typeof (value as PuckItem).props === "object";

// Membersihkan data dari editor sebelum dikirim: hanya type dan props yang dipertahankan (juga untuk blok di
// dalam slot), dan imageUrl (hiasan dari server) dibuang di semua tingkat karena tidak pernah disimpan.
function cleanProps(props: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "imageUrl") continue;
    out[key] = cleanValue(value);
  }
  return out;
}

function cleanValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => (isBlockLike(item) ? { type: item.type, props: cleanProps(item.props) } : cleanValue(item)));
  }
  if (value && typeof value === "object") return cleanProps(value as Record<string, unknown>);
  return value;
}

export function toSavedBlocks(content: ReadonlyArray<{ type: string; props: Record<string, unknown> }>): CmsBlock[] {
  return content.map((item) => ({ type: item.type, props: cleanProps(item.props) }) as unknown as CmsBlock);
}
