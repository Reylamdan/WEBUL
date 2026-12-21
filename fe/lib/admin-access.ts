import type { AdminModule, AdminProfile } from "./admin-auth";
import { ADMIN_NAV_GROUPS } from "@/components/admin/admin-nav-data";

/** Role dengan akses penuh. Harus sama dengan MASTER_ROLE di backend. */
export const MASTER_ROLE = "admin_utama";

type AccessSubject = Pick<AdminProfile, "role" | "modules">;

/**
 * Awalan URL -> modul. Ini cuma untuk kenyamanan tampilan (menyaring menu & mengalihkan halaman).
 * Penegak akses sebenarnya tetap backend: API menolak dengan 403 bila role tidak berhak.
 */
const PATH_MODULES: ReadonlyArray<readonly [string, AdminModule]> = [
  ["/admin/beranda", "beranda"],
  ["/admin/profil", "profil"],
  ["/admin/akademik", "akademik"],
  ["/admin/pmb", "pmb"],
  ["/admin/kehidupan-kampus", "kehidupan_kampus"],
  ["/admin/alumni", "alumni"],
  ["/admin/lpm", "lpm"],
  ["/admin/asisten-ai", "asisten_ai"],
  ["/admin/laporan-tahunan-rektor", "laporan_rektor"],
  // Pengaturan akun/password: hanya admin utama (modul ini tidak pernah diberikan ke role lain).
  ["/admin/pengaturan", "pengaturan"],
];

export function isMasterAdmin(admin: AccessSubject): boolean {
  return admin.role === MASTER_ROLE;
}

export function canAccessModule(admin: AccessSubject, module: AdminModule): boolean {
  return isMasterAdmin(admin) || admin.modules.includes(module);
}

export function moduleForPath(pathname: string): AdminModule | null {
  for (const [prefix, module] of PATH_MODULES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return module;
  }
  return null;
}

/** Path di luar peta modul (mis. /admin) hanya untuk admin utama; yang lain diarahkan ke halaman awalnya. */
export function canAccessPath(admin: AccessSubject, pathname: string): boolean {
  if (isMasterAdmin(admin)) return true;
  const module = moduleForPath(pathname);
  return module !== null && admin.modules.includes(module);
}

/** Grup menu sidebar yang boleh dilihat admin ini. */
export function getAllowedNavGroups(admin: AccessSubject) {
  return ADMIN_NAV_GROUPS.filter((group) => canAccessModule(admin, group.module));
}

/** Halaman pertama setelah login: menu pertama yang boleh diakses role tersebut. */
export function getHomePath(admin: AccessSubject): string {
  const first = getAllowedNavGroups(admin)[0]?.items[0];
  return first ? first.href : "/admin/login";
}
