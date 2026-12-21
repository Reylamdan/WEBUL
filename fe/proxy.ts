import { NextResponse, type NextRequest } from "next/server";
import { canAccessPath, getHomePath } from "@/lib/admin-access";
import { verifyCookieHeader } from "@/lib/admin-server";

// Lapisan 1 proteksi /admin (server-side, sebelum halaman dirender). Lapisan 2 ada di layout (panel)
// dan lapisan 3 (yang menentukan) di backend: setiap panggilan API memeriksa sesi + RBAC lagi.
// Tanpa sesi valid di server -> dialihkan ke /admin/login; tanpa hak modul -> ke halaman awal role-nya.

const LOGIN_PATH = "/admin/login";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const verified = await verifyCookieHeader(request.headers.get("cookie") ?? "");

  if (pathname === LOGIN_PATH) {
    // Sudah login valid: tidak perlu melihat form login lagi.
    if (verified) return NextResponse.redirect(new URL(getHomePath(verified.admin), request.url));
    return NextResponse.next();
  }

  if (!verified) {
    const response = NextResponse.redirect(new URL(LOGIN_PATH, request.url));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  if (pathname === "/admin" || !canAccessPath(verified.admin, pathname)) {
    return NextResponse.redirect(new URL(getHomePath(verified.admin), request.url));
  }

  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
