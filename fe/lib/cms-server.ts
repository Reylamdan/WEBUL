// Pengambilan halaman kustom (CMS) di SERVER Next.js. Hanya diimpor dari Server Component
// (React cache() tidak tersedia di bundel browser), terpisah dari lib/cms-api.ts yang aman untuk klien.
import { cache } from "react";
import type { CmsBlock, CmsPublicPage } from "@/lib/cms-api";

// Alamat backend yang dipanggil server Next.js. Aturannya sama dengan rewrites di next.config.ts:
// BACKEND_INTERNAL_URL bila ada, jika tidak NEXT_PUBLIC_API_URL; slash akhir dan "/api" dibuang.
const SERVER_API_ORIGIN = (process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

const FETCH_TIMEOUT_MS = 8000;

const isBlockArray = (value: unknown): value is CmsBlock[] => Array.isArray(value);

// Mengembalikan null bila halaman tidak ada / belum terbit (404 dari backend).
// Error jaringan atau 5xx dilempar supaya tidak salah dianggap "halaman tidak ada".
// React cache(): generateMetadata dan isi halaman memanggil fungsi yang sama dalam satu request,
// tetapi backend hanya dihubungi sekali.
export const getPublishedPage = cache(async (slug: string): Promise<CmsPublicPage | null> => {
  if (!SERVER_API_ORIGIN) {
    throw new Error("Alamat backend belum diatur (isi BACKEND_INTERNAL_URL atau NEXT_PUBLIC_API_URL).");
  }

  const response = await fetch(`${SERVER_API_ORIGIN}/api/pages/${encodeURIComponent(slug)}`, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error(`Gagal memuat halaman (HTTP ${response.status}).`);

  const body = (await response.json()) as { data?: { page?: CmsPublicPage } };
  const page = body?.data?.page;
  if (!page || typeof page.title !== "string" || !isBlockArray(page.blocks)) return null;
  return page;
});

