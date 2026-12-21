import "server-only";

import { cookies } from "next/headers";
import type { AdminProfile } from "@/lib/admin-auth";

// Verifikasi sesi admin DI SERVER Next.js. Cookie HttpOnly dari browser diteruskan ke backend (GET /api/auth/me);
// backend memeriksa JWT, baris sesi (dicabut/kedaluwarsa), akun aktif, dan versi sesi. Token tidak pernah
// disentuh JavaScript browser.

// Normalisasi: buang slash akhir dan "/api" yang mungkin ikut tertulis, agar tidak jadi "/api/api/...".
const BACKEND = (process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "")
  .trim()
  .replace(/\/+$/, "")
  .replace(/\/api$/i, "");

export type VerifiedAdmin = { admin: AdminProfile; csrfToken: string };

export async function verifyCookieHeader(cookieHeader: string): Promise<VerifiedAdmin | null> {
  if (!BACKEND || !cookieHeader) return null;
  try {
    const response = await fetch(`${BACKEND}/api/auth/me`, {
      headers: { cookie: cookieHeader, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      success?: boolean;
      data?: { admin?: AdminProfile; csrfToken?: string };
    };
    if (!body.success || !body.data?.admin || typeof body.data.csrfToken !== "string") return null;
    return { admin: body.data.admin, csrfToken: body.data.csrfToken };
  } catch {
    return null; // backend tidak terjangkau = fail closed
  }
}

/** Untuk Server Component. Harus dipanggil di dalam <Suspense> (membaca cookie = data per-request). */
export async function getVerifiedAdmin(): Promise<VerifiedAdmin | null> {
  const jar = await cookies();
  const header = jar
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");
  return verifyCookieHeader(header);
}
