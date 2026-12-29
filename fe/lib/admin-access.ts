import type { AdminProfile } from "./admin-auth";
import { ADMIN_NAV_GROUPS } from "@/components/admin/admin-nav-data";

/** Role dengan akses penuh. Harus sama dengan MASTER_ROLE di backend. */
export const MASTER_ROLE = "admin_utama";

type AccessSubject = Pick<AdminProfile, "role" | "pages">;

// Ini cuma untuk kenyamanan tampilan (menyaring menu & mengalihkan halaman).
// Penegak akses sebenarnya tetap backend: API menolak dengan 403 bila halaman tidak diberikan.

export function isMasterAdmin(admin: AccessSubject): boolean {
  return admin.role === MASTER_ROLE;
}

/** Menu pemilik sebuah URL: href terpanjang yang cocok (mis. /admin/profil/akreditasi bukan "Halaman Profil"). */
export function pageForPath(pathname: string): string | null {
  // Alamat lama yang menampilkan halaman UKM.
  const route = pathname.replace(/^\/admin\/kehidupan-kampus\/kegiatan-mahasiswa/, "/admin/kehidupan-kampus/ukm");
  let best: { id: string; href: string } | null = null;
  for (const item of ADMIN_NAV_GROUPS.flatMap((group) => group.items)) {
    const matches = route === item.href || route.startsWith(`${item.href}/`);
    if (matches && (!best || item.href.length > best.href.length)) best = item;
  }
  return best?.id ?? null;
}

/** Path di luar daftar menu (mis. /admin) hanya untuk admin utama; yang lain diarahkan ke halaman awalnya. */
export function canAccessPath(admin: AccessSubject, pathname: string): boolean {
  if (isMasterAdmin(admin)) return true;
  const page = pageForPath(pathname);
  return page !== null && admin.pages.includes(page);
}

/** Grup menu sidebar yang boleh dilihat admin ini, hanya berisi halaman yang diberikan. */
export function getAllowedNavGroups(admin: AccessSubject) {
  if (isMasterAdmin(admin)) return ADMIN_NAV_GROUPS;
  return ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => admin.pages.includes(item.id)),
  })).filter((group) => group.items.length > 0);
}

/** Halaman pertama setelah login: menu pertama yang boleh diakses akun tersebut. */
export function getHomePath(admin: AccessSubject): string {
  const first = getAllowedNavGroups(admin)[0]?.items[0];
  return first ? first.href : "/admin/login";
}
