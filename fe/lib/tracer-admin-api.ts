import { ApiError, buildUrl, type Paged } from "./api";
import { getAdminAuthorizationHeaders } from "./admin-auth";
import type { TracerFilters, TracerMetric, TracerSource, TracerSummary } from "@/components/alumni/tracer-study/tracer-types";

// Klien API admin Tracer Study (butuh login admin).
// Admin hanya MELIHAT dan MENGUNDUH data yang dikirim alumni lewat form di halaman user;
// tidak ada tambah, ubah, ataupun import data.

// Satu kiriman alumni: data diri + jawaban survei.
export interface TracerSubmission {
  id: string;
  surveyYear: number;
  fullName: string;
  nim: string;
  studyProgram: string;
  graduationYear: number;
  email: string;
  phone: string | null;
  channel: string;
  submittedAt: string;
  f8: number | null;
  f14: number | null;
  f502: number | null;
  f505: number | null;
}

export interface TracerYearSummary {
  year: number;
  total: number;
}

export interface TracerFilterOptions {
  years: TracerYearSummary[];
  programs: string[];
}

export interface TracerSubmissionFilters {
  year?: number | "";
  program?: string;
  q?: string;
}

export interface TracerListParams extends TracerSubmissionFilters {
  page?: number;
  limit?: number;
}

export interface TracerSubmissionIds {
  ids: string[];
  total: number;
  capped: boolean;
}

// Data untuk PDF: kiriman terpilih + statistik yang dihitung dari kiriman tersebut.
export interface TracerExportData {
  generatedAt: string;
  total: number;
  years: number[];
  programs: string[];
  items: TracerSubmission[];
  summary: { totalRespondents: number; metrics: TracerMetric[] };
}

// Batas jumlah data dalam satu PDF (sama dengan backend: validators/tracerStudyAdminValidator.js).
export const EXPORT_MAX_IDS = 500;

interface Envelope<T> {
  success: boolean;
  data?: T;
  message?: string;
  code?: string;
  errors?: Array<{ field?: string; message: string }>;
}

async function adminRequest<T>(path: string, init: RequestInit = {}, params?: Record<string, string | number | undefined>) {
  let response: Response;
  try {
    response = await fetch(buildUrl(path, params), {
      cache: "no-store",
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...getAdminAuthorizationHeaders(),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError("Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.", 0, "NETWORK_ERROR");
  }

  let body: Envelope<T> | null = null;
  try {
    body = (await response.json()) as Envelope<T>;
  } catch {
    body = null;
  }

  if (!response.ok || !body || body.success === false) {
    // Pesan validasi per field digabung agar admin tahu bagian mana yang salah.
    const details = body?.errors
      ?.slice(0, 5)
      .map((item) => (item.field ? `${item.field}: ${item.message}` : item.message))
      .join("; ");
    throw new ApiError(
      [body?.message, details].filter(Boolean).join(": ") || "Terjadi kesalahan pada server.",
      response.status,
      body?.code,
    );
  }
  return body;
}

const filterParams = (filters: TracerSubmissionFilters) => ({
  year: filters.year === "" ? undefined : filters.year,
  program: filters.program || undefined,
  q: filters.q?.trim() || undefined,
});

export const tracerAdminApi = {
  summary: (params: { year?: number; program?: string }, signal?: AbortSignal) =>
    adminRequest<TracerSummary>("/admin/tracer-study/summary", { signal }, {
      year: params.year,
      program: params.program || undefined,
    }).then((r) => r.data!),

  filters: () => adminRequest<TracerFilterOptions>("/admin/tracer-study/filters").then((r) => r.data!),

  list: (params: TracerListParams) =>
    adminRequest<Paged<TracerSubmission>>("/admin/tracer-study/submissions", {}, {
      page: params.page,
      limit: params.limit,
      ...filterParams(params),
    }).then((r) => r.data!),

  // Semua id yang cocok dengan filter (untuk "pilih semua hasil filter").
  ids: (filters: TracerSubmissionFilters) =>
    adminRequest<TracerSubmissionIds>("/admin/tracer-study/submissions/ids", {}, filterParams(filters)).then(
      (r) => r.data!,
    ),

  // Mengambil data lengkap kiriman terpilih untuk dibuat menjadi PDF.
  exportData: (ids: string[]) =>
    adminRequest<TracerExportData>("/admin/tracer-study/export", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }).then((r) => r.data!),

  // Menghapus satu kiriman (data ganda/spam); data diri dan jawabannya ikut terhapus.
  remove: (id: string) =>
    adminRequest<undefined>(`/admin/tracer-study/submissions/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

// Sumber grafik halaman admin: hanya kiriman alumni dari form (bukan data lama).
export const adminTracerSource: TracerSource = {
  fetchFilters: async (): Promise<TracerFilters> => {
    const data = await tracerAdminApi.filters();
    return { years: data.years.map((row) => row.year), programs: data.programs };
  },
  fetchSummary: (params, signal) => tracerAdminApi.summary(params, signal),
};
