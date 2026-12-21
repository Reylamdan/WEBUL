import type { ReactNode } from "react";
import type { CmsBlock } from "@/lib/cms-api";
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
} from "./blocks";

// Satu-satunya tempat yang memetakan tipe blok dari backend ke komponen untuk halaman publik.
// Menambah blok baru = tambah entri di backend (be/src/config/cmsBlocks.js) + satu komponen di blocks.tsx
// + satu case di sini + satu entri di puck-config.tsx. Komponen layout memanggil renderBlocks() untuk isi
// slot-nya. Tipe yang tidak dikenal (mis. blok dari versi backend yang lebih baru) diabaikan, bukan membuat
// halaman error.
function renderBlocks(blocks: CmsBlock[] | undefined, topLevel = false): ReactNode {
  return (blocks ?? []).map((block, index) => {
    switch (block.type) {
      case "hero":
        return <HeroBlock asHeading={topLevel && index === 0} key={block.props.id} {...block.props} />;
      case "richText":
        return <RichTextBlock key={block.props.id} {...block.props} />;
      case "image":
        return <ImageBlock key={block.props.id} {...block.props} />;
      case "button":
        return <ButtonBlock key={block.props.id} {...block.props} />;
      case "heading":
        return <HeadingBlock key={block.props.id} {...block.props} />;
      case "paragraph":
        return <ParagraphBlock key={block.props.id} {...block.props} />;
      case "banner":
        return <BannerBlock key={block.props.id} {...block.props} />;
      case "imageText":
        return <ImageTextBlock key={block.props.id} {...block.props} />;
      case "infoCard":
        return <InfoCardBlock key={block.props.id} {...block.props} />;
      case "faq":
        return <FaqBlock key={block.props.id} {...block.props} />;
      case "gallery":
        return <GalleryBlock key={block.props.id} {...block.props} />;
      case "video":
        return <VideoBlock key={block.props.id} {...block.props} />;
      case "spacer":
        return <SpacerBlock key={block.props.id} {...block.props} />;
      case "section":
        return <SectionBlock key={block.props.id} {...block.props} content={<div className="pb-slot">{renderBlocks(block.props.content)}</div>} />;
      case "twoColumns":
        return (
          <TwoColumnsBlock
            key={block.props.id}
            {...block.props}
            left={<div className="pb-slot">{renderBlocks(block.props.left)}</div>}
            right={<div className="pb-slot">{renderBlocks(block.props.right)}</div>}
          />
        );
      case "threeColumns":
        return (
          <ThreeColumnsBlock
            key={block.props.id}
            {...block.props}
            col1={<div className="pb-slot">{renderBlocks(block.props.col1)}</div>}
            col2={<div className="pb-slot">{renderBlocks(block.props.col2)}</div>}
            col3={<div className="pb-slot">{renderBlocks(block.props.col3)}</div>}
          />
        );
      default:
        return null;
    }
  });
}

export function PageRenderer({ blocks }: { blocks: CmsBlock[] }) {
  return <>{renderBlocks(blocks, true)}</>;
}
