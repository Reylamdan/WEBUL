"use client";

import { UsersRound, Landmark, GraduationCap, CalendarDays, Building2, Files, Settings2, PanelsTopLeft, ChevronDown } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminIcon } from "./admin-icons";
import type { AdminProfile } from "@/lib/admin-auth";
import { getAllowedNavGroups } from "@/lib/admin-access";

const sectionIcons: Record<string, typeof Landmark> = { alumni: UsersRound, profil: Landmark, akademik: GraduationCap, pmb: CalendarDays, kehidupan_kampus: Building2, lpm: Files };

export function AdminSidebar({
  admin,
  collapsed,
  isOpen,
  onClose,
  onToggleCollapsed,
}: {
  admin: AdminProfile;
  collapsed: boolean;
  isOpen: boolean;
  onClose: () => void;
  onToggleCollapsed: () => void;
}) {
  const pathname = usePathname();
  useEffect(() => {
    if (!isOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [isOpen, onClose]);
  const [searchQuery, setSearchQuery] = useState("");
  // Grup menu yang dilipat admin; grup yang berisi halaman aktif selalu terbuka.
  const [closedGroups, setClosedGroups] = useState<Set<string>>(() => new Set(getAllowedNavGroups(admin).map(group => group.groupTitle)));
  const navRef = useRef<HTMLElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  const hasScrolledRef = useRef(false);

  // Scroll active item into view on pathname change
  useEffect(() => {
    hasScrolledRef.current = false;
  }, [pathname]);

  useEffect(() => {
    if (hasScrolledRef.current) return;
    const el = activeRef.current;
    const nav = navRef.current;
    if (el && nav) {
      hasScrolledRef.current = true;
      // Use requestAnimationFrame to ensure layout is settled
      requestAnimationFrame(() => {
        el.scrollIntoView({ block: "nearest", behavior: "instant" });
      });
    }
  });

  const activeRefCallback = useCallback(
    (node: HTMLAnchorElement | null) => {
      activeRef.current = node;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname]
  );

  // Hanya menu yang boleh diakses role ini yang tampil (dan bisa dicari).
  const allowedGroups = useMemo(() => getAllowedNavGroups(admin), [admin]);

  const filteredGroups = useMemo(() => {
    if (!searchQuery.trim()) return allowedGroups;
    const q = searchQuery.toLowerCase().trim();
    return allowedGroups.map((group) => {
      const items = group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.section.toLowerCase().includes(q) ||
          group.groupTitle.toLowerCase().includes(q)
      );
      return { ...group, items };
    }).filter((group) => group.items.length > 0);
  }, [searchQuery, allowedGroups]);

  const isItemActive = (href: string, id: string) => {
    if (pathname.endsWith("/kegiatan-mahasiswa") && href.endsWith("/ukm")) return true;
    if (pathname === href) return true;
    // Only match child routes if no other sibling item is an exact match
    if (href !== "/admin" && pathname.startsWith(`${href}/`)) {
      const group = filteredGroups.find((g) =>
        g.items.some((item) => item.id === id)
      );
      if (group) {
        const hasExactMatch = group.items.some(
          (item) => item.id !== id && pathname === item.href
        );
        if (hasExactMatch) return false;
      }
      return true;
    }
    return false;
  };

  const toggleGroup = (title: string) =>
    setClosedGroups((current) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="admin-sidebar-backdrop"
          onClick={onClose}
        />
      )}

      <aside
        aria-label="Sidebar Menu Admin"
        className={`admin-sidebar ${isOpen ? "is-open" : ""}`}
      >
        {/* Brand Header */}
        <div className="admin-sidebar-brand">
          <Link className="admin-brand-link" href="/admin" onClick={onClose}>
            <Image
              alt="Universitas LIA"
              className="admin-brand-logo"
              height={34}
              src="/Logo-Universitas-LIA-scaled.png"
              width={140}
            />
            <span className="admin-brand-badge">CMS</span>
          </Link>

          <button
            aria-label="Tutup sidebar"
            className="admin-icon-btn admin-sidebar-close-btn"
            onClick={onClose}
            type="button"
          >
            <AdminIcon name="close" size={20} />
          </button>
          <button
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            aria-pressed={collapsed}
            className="admin-icon-btn admin-collapse-btn"
            onClick={onToggleCollapsed}
            title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            type="button"
          >
            <AdminIcon name="panel" size={18} />
          </button>
        </div>

        {/* Quick Menu Search */}
        <div className="admin-sidebar-search">
          <div className="admin-sidebar-search-box">
            <AdminIcon className="admin-search-icon" name="search" size={15} />
            <input
              aria-label="Cari menu halaman"
              className="admin-sidebar-search-input"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu"
              type="text"
              value={searchQuery}
            />
            {searchQuery && (
              <button
                aria-label="Hapus pencarian"
                className="admin-search-clear"
                onClick={() => setSearchQuery("")}
                type="button"
              >
                <AdminIcon name="close" size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Groups */}
        <div className="ul-index">
          <strong>Navigasi</strong>
          <button type="button" onClick={() => setClosedGroups(closedGroups.size ? new Set() : new Set(allowedGroups.map(group => group.groupTitle)))}>{closedGroups.size ? "Buka semua" : "Ringkas"}</button>
        </div>
        <nav aria-label="Modul administrasi" className="admin-sidebar-nav" ref={navRef}>
          {filteredGroups.map((group) => {
            const hasActive = group.items.some((item) => isItemActive(item.href, item.id));
            // Saat mencari, semua hasil dibuka agar tidak tersembunyi di grup yang dilipat.
            const single = group.items.length === 1;
            const Icon = sectionIcons[group.module] ?? (group.groupTitle === "Halaman & Menu" ? PanelsTopLeft : Settings2);
            const isClosed = !single && !hasActive && !searchQuery.trim() && closedGroups.has(group.groupTitle);
            return (
              <div className={`admin-nav-group${isClosed ? " is-closed" : ""}`} key={group.groupTitle}>
                {!single && (
                  <button
                    aria-expanded={!isClosed}
                    className="admin-group-title"
                    disabled={hasActive || !!searchQuery.trim()}
                    onClick={() => toggleGroup(group.groupTitle)}
                    type="button"
                  >
                    <Icon size={18} strokeWidth={1.7} />
                    <span>{group.module === "lpm" ? "Penjaminan Mutu" : group.groupTitle}</span>
                    <ChevronDown className="admin-group-chevron" size={15} />
                  </button>
                )}
                <ul className="admin-group-list" data-nested={!single}>
                  {group.items.map((item) => {
                    const active = isItemActive(item.href, item.id);
                    return (
                      <li key={item.id}>
                        <Link
                          aria-current={active ? "page" : undefined}
                          className={`admin-nav-link ${active ? "is-active" : ""}`}
                          href={item.href}
                          onClick={onClose}
                          ref={active ? activeRefCallback : undefined}
                          title={item.label}
                        >
                          <span className="admin-nav-icon">
                            <AdminIcon name={item.icon} size={18} />
                          </span>
                          <span className="admin-nav-label">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}

          {filteredGroups.length === 0 && (
            <div className="admin-sidebar-empty">
              <p>Halaman tidak ditemukan</p>
            </div>
          )}
        </nav>
      </aside>
    </>
  );
}
