"use client";

import { ChevronRight, House } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdminIcon } from "./admin-icons";
import { logoutAdmin, type AdminProfile } from "@/lib/admin-auth";
import { getAllowedNavGroups } from "@/lib/admin-access";
import type { AdminNavItem } from "./admin-nav-data";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "AD").slice(0, 2);
  return letters.toUpperCase();
}

// Profil admin yang sedang login: nama, role, dan tombol keluar.
function ProfileMenu({ admin }: { admin: AdminProfile }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="admin-profile" ref={rootRef}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        className="admin-profile-trigger"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span className="admin-user-avatar">{getInitials(admin.name)}</span>
        <span className="admin-user-info">
          <span className="admin-user-name">{admin.name}</span>
          <span className="admin-user-role">{admin.roleLabel}</span>
        </span>
        <AdminIcon name="chevronDown" size={14} />
      </button>

      {open && (
        <div className="admin-profile-menu" role="menu">
          <div className="admin-profile-menu-head">
            <strong>{admin.name}</strong>
            <span>{admin.email}</span>
            <span className="admin-profile-role">{admin.roleLabel}</span>
          </div>
          <Link className="admin-menu-item" href="/" onClick={() => setOpen(false)} role="menuitem" target="_blank">
            <AdminIcon name="external" size={16} />
            Buka beranda website
          </Link>
          <button
            className="admin-menu-item is-danger"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              setLogoutError("");
              try {
                await logoutAdmin(); // server mencabut sesi + menghapus cookie
                window.location.href = "/admin/login";
              } catch {
                setLeaving(false);
                setLogoutError("Gagal keluar. Periksa koneksi lalu coba lagi.");
              }
            }}
            role="menuitem"
            type="button"
          >
            <AdminIcon name="logout" size={16} />
            {leaving ? "Keluar..." : "Keluar"}
          </button>
          {logoutError ? (
            <span className="admin-profile-role" role="alert">
              {logoutError}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

const publicPages: Record<string, string> = {
  "/admin/akademik/kalender-akademik": "/akademik/kalender-akademik",
  "/admin/akademik/kurikulum": "/akademik/kurikulum",
  "/admin/alumni/tracer-study": "/alumni/tracer-study",
  "/admin/beranda": "/",
  "/admin/halaman-kustom/footer": "/",
  "/admin/halaman-kustom/menu": "/",
  "/admin/kehidupan-kampus/agenda-acara": "/kehidupan-kampus/agenda-acara",
  "/admin/kehidupan-kampus/berita-terkini": "/kehidupan-kampus/berita-terkini",
  "/admin/kehidupan-kampus/kegiatan-mahasiswa": "/kehidupan-kampus/kegiatan-mahasiswa",
  "/admin/kehidupan-kampus/pengumuman": "/kehidupan-kampus/pengumuman",
  "/admin/kehidupan-kampus/ukm": "/kehidupan-kampus/ukm",
  "/admin/laporan-tahunan-rektor": "/laporan-tahunan-rektor",
  "/admin/lpm/benchmarking": "/lpm/benchmarking",
  "/admin/lpm/kegiatan": "/lpm/kegiatan",
  "/admin/lpm/laporan-audit-mutu": "/lpm/laporan-lpm/laporan-tahunan-audit-mutu-internal",
  "/admin/lpm/laporan-rtm-rtl": "/lpm/laporan-lpm/laporan-tahunan-rtm-rtl",
  "/admin/lpm/manajemen-arsip": "/lpm/manajemen-arsip",
  "/admin/pmb/biaya-kuliah": "/pmb",
  "/admin/pmb/cara-pembayaran": "/pmb/cara-pembayaran",
  "/admin/pmb/mahasiswa-asing": "/pmb",
  "/admin/pmb/pengunduran-diri": "/pmb/pengunduran-diri",
  "/admin/pmb/periode-pendaftaran": "/pmb",
  "/admin/pmb/rpl": "/pmb",
  "/admin/profil": "/profil",
  "/admin/profil/akreditasi": "/profil/akreditasi",
  "/admin/profil/fasilitas": "/profil/fasilitas-kampus",
  "/admin/profil/struktur-organisasi": "/profil/struktur-organisasi",
};

export function AdminHeader({
  admin,
  onToggleSidebar,
}: {
  admin: AdminProfile;
  onToggleSidebar: () => void;
}) {
  const pathname = usePathname();
  const publicPath = publicPages[pathname];

  // Cari menu aktif untuk breadcrumb
  let currentItem: AdminNavItem | null = null;
  let currentGroup = "";
  const route = pathname.replace(/kegiatan-mahasiswa$/, "ukm");

  for (const group of getAllowedNavGroups(admin)) {
    for (const item of [...group.items].sort((a, b) => b.href.length - a.href.length)) {
      if (item.href === route || (item.href !== "/admin" && pathname.startsWith(`${item.href}/`))) {
        currentItem = item;
        currentGroup = group.items.length === 1 ? "" : group.module === "lpm" ? "Penjaminan Mutu" : group.groupTitle;
        break;
      }
    }
    if (currentItem) break;
  }

  return (
    <header className="admin-header">
      <div className="admin-header-left">
        <button
          aria-label="Buka menu navigasi"
          className="admin-hamburger-btn"
          onClick={onToggleSidebar}
          type="button"
        >
          <AdminIcon name="menu" size={18} />
        </button>

        {/* Judul halaman ada di isi halaman (h1); topbar cukup menunjukkan posisi. */}
        <nav aria-label="Breadcrumb" className="admin-header-breadcrumb">
          <Link href="/admin" aria-label="Halaman awal"><House size={16} /></Link>
          {currentGroup && <><ChevronRight size={14} /><span>{currentGroup}</span></>}
          {currentItem && (
            <>
              <ChevronRight size={14} />
              <span aria-current="page" className="admin-breadcrumb-active">
                {currentItem.href === route ? currentItem.label : "Editor halaman"}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="admin-header-right">
        {publicPath && <Link className="admin-header-action-btn" href={publicPath} target="_blank" rel="noopener noreferrer">
          <span>Lihat di website</span>
          <AdminIcon name="external" size={14} />
        </Link>}
        <ProfileMenu admin={admin} />
      </div>
    </header>
  );
}
