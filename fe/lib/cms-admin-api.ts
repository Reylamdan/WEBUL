// Klien API admin untuk halaman kustom (CMS) dan menu navigasi dinamis. Khusus admin utama:
// backend menolak role lain dengan 403 (be/README-CMS.md). Bentuk data mengikuti backend.
import type { FooterConfig } from "@/lib/cms-footer-types";
import { ApiError, buildUrl, type Paged } from "./api";
import { getAdminAuthorizationHeaders } from "./admin-auth";
import type { CmsBlock } from "./cms-api";

// ---------------------------------------------------------------------
// Tipe data
// ---------------------------------------------------------------------
export type CmsPageStatus = "draft" | "published";

export interface CmsPageContent {
  title: string;
  description: string;
  blocks: CmsBlock[];
}

export interface CmsAdminPageSummary {
  id: string;
  slug: string;
  title: string;
  status: CmsPageStatus;
  isPublished: boolean;
  // Sudah pernah terbit, dan draft berubah sejak terbitan terakhir.
  hasUnpublishedChanges: boolean;
  publicPath: string;
  publishedAt: string | null;
  draftUpdatedAt: string;
  createdAt: string;
  // Penanda versi untuk kunci optimistik: kirim kembali pada PATCH/publish/restore.
  updatedAt: string;
}

export interface CmsAdminPage extends CmsAdminPageSummary {
  draft: CmsPageContent;
  published: CmsPageContent | null;
}

export interface CmsVersionSummary {
  versionNo: number;
  note: string;
  createdAt: string;
}

export interface CmsMenuItem {
  id: string;
  label: string;
  pageId: string | null;
  href: string | null;
  parentId: string | null;
  staticParentId: string | null;
  builtinKey: string | null;
  isBuiltin: boolean;
  sortOrder: number;
  isVisible: boolean;
  openNewTab: boolean;
  page: { id: string; title: string; slug: string; status: CmsPageStatus } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CmsMenuInput {
  label?: string;
  pageId?: string | null;
  href?: string | null;
  parentId?: string | null;
  staticParentId?: string | null;
  // Taruh SEBELUM item saudara ini; null/tidak dikirim = paling akhir di induknya.
  beforeId?: string | null;
  isVisible?: boolean;
  openNewTab?: boolean;
}

// Pohon menu bawaan yang dikirim ke backend saat "Kelola seluruh navbar".
export interface CmsDefaultMenuNode {
  key: string;
  label: string;
  href?: string | null;
  children?: CmsDefaultMenuNode[];
}

export interface CmsSyncDefaultsResult {
  inserted: number;
  moved: number;
  items: CmsMenuItem[];
}

export interface CmsReorderEntry {
  id: string;
  parentId: string | null;
  staticParentId: string | null;
  sortOrder: number;
}

export interface CmsListParams {
  page?: number;
  limit?: number;
  status?: CmsPageStatus | "";
  search?: string;
}

export interface CmsUploadResult {
  imagePath: string;
  imageUrl: string;
  width: number;
  height: number;
}

// config null = footer belum pernah disimpan (website memakai footer bawaan).
export interface CmsFooterState {
  config: FooterConfig | null;
  updatedAt: string | null;
}

// Kedalaman maksimal menu; harus sama dengan MENU_LIMITS.MAX_DEPTH di backend (be/src/config/cms.js).
export const MENU_MAX_DEPTH = 6;

// Id menu bawaan (components/site-shell.tsx) yang boleh dijadikan induk dropdown. Harus sama dengan
// STATIC_MENU_PARENT_IDS di backend (be/src/config/cms.js).
export const STATIC_MENU_PARENT_IDS = ["profil", "akademik", "pmb", "lppm", "kehidupan", "alumni", "lpm", "laporan"] as const;

// ---------------------------------------------------------------------
// Error: membawa rincian per blok (422 saat publish) agar bisa ditampilkan
// ---------------------------------------------------------------------
export interface CmsErrorDetail {
  blockIndex?: number | null;
  blockId?: string | null;
  type?: string | null;
  field?: string;
  message: string;
}

export class CmsApiError extends ApiError {
  details: CmsErrorDetail[];

  constructor(message: string, status: number, code?: string, details: CmsErrorDetail[] = []) {
    super(message, status, code);
    this.name = "CmsApiError";
    this.details = details;
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  message?: string;
  code?: string;
  errors?: CmsErrorDetail[];
}

async function cmsRequest<T>(path: string, init: RequestInit = {}, params?: Record<string, string | number | undefined>) {
  let response: Response;
  try {
    response = await fetch(buildUrl(`/admin/cms${path}`, params), {
      cache: "no-store",
      ...init,
      headers: {
        // FormData (unggah gambar) harus diberi boundary otomatis oleh browser, jadi tanpa Content-Type manual.
        ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...getAdminAuthorizationHeaders(),
        ...init.headers,
      },
    });
  } catch {
    throw new CmsApiError("Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.", 0, "NETWORK_ERROR");
  }

  let body: Envelope<T> | null = null;
  try {
    body = (await response.json()) as Envelope<T>;
  } catch {
    body = null;
  }

  if (!response.ok || !body || body.success === false) {
    throw new CmsApiError(
      body?.message || "Terjadi kesalahan pada server.",
      response.status,
      body?.code,
      Array.isArray(body?.errors) ? body!.errors! : [],
    );
  }
  return body;
}

const json = (value: unknown): RequestInit => ({ body: JSON.stringify(value) });
const enc = encodeURIComponent;

// ---------------------------------------------------------------------
// Endpoint
// ---------------------------------------------------------------------
export const cmsAdminApi = {
  // ----- Halaman -----
  listPages: (params: CmsListParams) =>
    cmsRequest<Paged<CmsAdminPageSummary>>("/pages", {}, {
      page: params.page,
      limit: params.limit,
      status: params.status || undefined,
      search: params.search || undefined,
    }).then((r) => r.data!),

  getPage: (id: string) => cmsRequest<{ page: CmsAdminPage }>(`/pages/${enc(id)}`).then((r) => r.data!.page),

  createPage: (input: { title: string; slug?: string; description?: string }) =>
    cmsRequest<{ page: CmsAdminPage }>("/pages", { method: "POST", ...json(input) }).then((r) => r.data!.page),

  updatePage: (
    id: string,
    input: { updatedAt: string; title?: string; slug?: string; description?: string; blocks?: CmsBlock[] },
  ) => cmsRequest<{ page: CmsAdminPage }>(`/pages/${enc(id)}`, { method: "PATCH", ...json(input) }).then((r) => r.data!.page),

  deletePage: (id: string) => cmsRequest<undefined>(`/pages/${enc(id)}`, { method: "DELETE" }),

  publishPage: (id: string, input: { updatedAt: string; note?: string }) =>
    cmsRequest<{ page: CmsAdminPage; versionNo: number | null; warning?: string }>(`/pages/${enc(id)}/publish`, {
      method: "POST",
      ...json(input),
    }).then((r) => r.data!),

  unpublishPage: (id: string) =>
    cmsRequest<{ page: CmsAdminPage }>(`/pages/${enc(id)}/unpublish`, { method: "POST", ...json({}) }).then(
      (r) => r.data!.page,
    ),

  listVersions: (id: string) =>
    cmsRequest<{ versions: CmsVersionSummary[] }>(`/pages/${enc(id)}/versions`).then((r) => r.data!.versions),

  restoreVersion: (id: string, input: { updatedAt: string; versionNo: number }) =>
    cmsRequest<{ page: CmsAdminPage }>(`/pages/${enc(id)}/restore`, { method: "POST", ...json(input) }).then(
      (r) => r.data!.page,
    ),

  uploadImage: (pageId: string, file: File) => {
    const form = new FormData();
    form.append("image", file);
    return cmsRequest<CmsUploadResult>(`/pages/${enc(pageId)}/media`, { method: "POST", body: form }).then((r) => r.data!);
  },

  // ----- Menu -----
  listMenu: () => cmsRequest<{ items: CmsMenuItem[] }>("/menu").then((r) => r.data!.items),

  createMenuItem: (input: CmsMenuInput) =>
    cmsRequest<{ item: CmsMenuItem }>("/menu", { method: "POST", ...json(input) }).then((r) => r.data!.item),

  updateMenuItem: (id: string, input: CmsMenuInput) =>
    cmsRequest<{ item: CmsMenuItem }>(`/menu/${enc(id)}`, { method: "PATCH", ...json(input) }).then((r) => r.data!.item),

  syncDefaultMenu: (items: CmsDefaultMenuNode[]) =>
    cmsRequest<CmsSyncDefaultsResult>("/menu/sync-defaults", { method: "POST", ...json({ items }) }).then((r) => r.data!),

  deleteMenuItem: (id: string) => cmsRequest<undefined>(`/menu/${enc(id)}`, { method: "DELETE" }),

  reorderMenu: (items: CmsReorderEntry[]) =>
    cmsRequest<{ items: CmsMenuItem[] }>("/menu/order", { method: "PUT", ...json({ items }) }).then((r) => r.data!.items),

  // ---- Footer website ----
  getFooter: () => cmsRequest<CmsFooterState>("/footer").then((r) => r.data!),
  saveFooter: (config: FooterConfig, updatedAt: string | null) =>
    cmsRequest<CmsFooterState>("/footer", { method: "PUT", ...json({ config, updatedAt }) }).then((r) => r.data!),
  resetFooter: () => cmsRequest<CmsFooterState>("/footer", { method: "DELETE" }).then((r) => r.data!),
};

// ---------------------------------------------------------------------
// Pesan error yang ramah untuk admin
// ---------------------------------------------------------------------
export function cmsErrorMessage(error: unknown): string {
  if (error instanceof CmsApiError) {
    if (error.status === 403) return "Hanya admin utama yang dapat mengelola halaman kustom.";
    if (error.status === 409 && error.code === "PAGE_CONFLICT") {
      return "Halaman ini sudah diubah di tempat lain. Muat ulang halaman lalu coba lagi.";
    }
    if (error.status === 413) return error.message;
    if (error.status === 429) return "Terlalu banyak permintaan. Coba lagi beberapa saat lagi.";
    if (error.details.length > 0 && error.code !== "PAGE_NOT_PUBLISHABLE") {
      return [error.message, ...error.details.map((d) => d.message)].join(": ");
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "Terjadi kesalahan.";
}
