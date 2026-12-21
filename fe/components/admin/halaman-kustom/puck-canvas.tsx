"use client";

import { Puck } from "@puckeditor/core";
import { createAiPlugin } from "@puckeditor/plugin-ai";
// Versi tanpa @import ke CDN pihak ketiga (cdn.puck.run): editor tidak boleh bergantung pada server luar.
import "@puckeditor/core/no-external.css";
import "@puckeditor/plugin-ai/styles.css";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { CmsBlock } from "@/lib/cms-api";
import "@/components/page-builder/page-builder.css";
import { createImageRegistry, createPuckConfig, toPuckData, toSavedBlocks } from "./puck-config";

// Tombol "Publish" bawaan Puck disembunyikan: alur simpan/terbit memakai bilah aksi kita (editor-toolbar.tsx)
// yang ada di atas kanvas dan selalu satu baris.
const HideDefaultActions = () => <></>;

// WAJIB berupa objek konstan di luar komponen. Bila `overrides` dibuat ulang di setiap render, Puck membangun
// ulang seluruh tata letaknya (termasuk iframe kanvas) setiap kali halaman induk render ulang.
const PUCK_OVERRIDES = { headerActions: HideDefaultActions };

// Plugin "Build with AI" (panel kiri). Juga WAJIB konstan di luar komponen. Permintaan lewat /api/puck/*
// (app/api/puck/[...all]/route.ts), tempat sesi admin diperiksa dan kunci API disimpan di server.
// Mode design dimatikan (AI hanya menyusun dari komponen yang sudah ada) dan lampiran file dinonaktifkan
// supaya tidak ada berkas yang terkirim ke layanan luar.
const AI_PLUGIN = createAiPlugin({
  designMode: false,
  defaultMode: "assembly",
  chat: {
    attachments: { enabled: false },
    examplePrompts: [],
  },
});
const PUCK_PLUGINS = [AI_PLUGIN];

export interface PuckCanvasProps {
  pageId: string;
  title: string;
  initialBlocks: CmsBlock[];
  onBlocksChange: (blocks: CmsBlock[]) => void;
}

// Muat dengan next/dynamic { ssr: false }: Puck hanya berjalan di browser.
// `initialBlocks` hanya isi AWAL; editor mengelola datanya sendiri. Untuk memuat ulang (mis. setelah
// memulihkan versi), pemanggil harus me-remount komponen ini dengan key baru.
export default function PuckCanvas({ pageId, title, initialBlocks, onBlocksChange }: PuckCanvasProps) {
  const images = useMemo(() => createImageRegistry(initialBlocks), [initialBlocks]);
  const config = useMemo(() => createPuckConfig({ pageId, images }), [pageId, images]);
  const data = useMemo(() => toPuckData(initialBlocks), [initialBlocks]);

  // onChange harus stabil: Puck bisa memanggilnya saat pertama dimuat, dan induk (PageEditor) render ulang
  // setiap kali dipanggil. Callback terbaru disimpan di ref supaya identitas fungsinya tidak berubah.
  const onBlocksChangeRef = useRef(onBlocksChange);
  useEffect(() => {
    onBlocksChangeRef.current = onBlocksChange;
  }, [onBlocksChange]);
  const handleChange = useCallback((next: { content: unknown }) => {
    onBlocksChangeRef.current(toSavedBlocks(next.content as Parameters<typeof toSavedBlocks>[0]));
  }, []);

  return (
    <Puck
      config={config}
      data={data}
      headerTitle={title}
      height="100%"
      onChange={handleChange}
      overrides={PUCK_OVERRIDES}
      plugins={PUCK_PLUGINS}
    />
  );
}
