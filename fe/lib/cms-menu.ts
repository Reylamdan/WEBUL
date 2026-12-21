"use client";

import { useEffect, useMemo, useState } from "react";
import type { MenuNode, NavItem } from "@/components/site-shell";
import { fetchCmsMenu, type CmsMenuNode, type CmsPublicMenu } from "@/lib/cms-api";

// Menu dinamis dimuat di browser setelah halaman tampil: menu bawaan langsung terlihat, item buatan
// admin menyusul. Hasilnya disimpan di memori selama sesi agar berpindah halaman tidak memicu
// pemuatan ulang dan item menu tidak berkedip. Bila backend gagal dijangkau, menu bawaan tetap utuh.
const TTL_MS = 5 * 60 * 1000;

let cached: { data: CmsPublicMenu; at: number } | null = null;
let inflight: Promise<CmsPublicMenu | null> | null = null;

function isFresh() {
  return cached !== null && Date.now() - cached.at < TTL_MS;
}

function loadMenu(): Promise<CmsPublicMenu | null> {
  if (!inflight) {
    inflight = fetchCmsMenu()
      .then((data) => {
        if (!data || !Array.isArray(data.topLevel) || typeof data.underStatic !== "object") return null;
        cached = { data, at: Date.now() };
        return data;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useCmsMenu(): CmsPublicMenu | null {
  const [menu, setMenu] = useState<CmsPublicMenu | null>(() => cached?.data ?? null);

  useEffect(() => {
    if (isFresh()) return;
    let cancelled = false;
    loadMenu().then((data) => {
      if (!cancelled && data) setMenu(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return menu;
}

// Item menu bawaan memakai kunci tetapnya sebagai id (mis. "laporan"), sehingga gaya khusus yang
// bergantung pada id di site-shell tetap berlaku setelah navbar dikelola admin.
const nodeId = (node: CmsMenuNode) => node.key ?? `cms-${node.id}`;

function toMenuNode(node: CmsMenuNode): MenuNode {
  return {
    id: nodeId(node),
    label: node.label,
    href: node.href ?? undefined,
    newTab: node.openNewTab || undefined,
    children: node.children.length > 0 ? node.children.map(toMenuNode) : undefined,
  };
}

// Menggabungkan menu bawaan dengan menu buatan admin:
//  - item "underStatic" masuk ke dalam dropdown menu bawaan yang sesuai (mis. "profil"),
//  - item "topLevel" ditaruh setelah semua menu bawaan.
// Menu bawaan tidak pernah dihapus atau diubah urutannya.
export function mergeNavigation(base: NavItem[], menu: CmsPublicMenu | null): NavItem[] {
  if (!menu) return base;

  // Navbar dikelola penuh admin: seluruh isi navbar berasal dari database. Bila hasilnya kosong
  // (mis. semua item disembunyikan/dihapus), pakai menu bawaan di kode agar situs tidak tanpa navigasi.
  if (menu.managed) {
    if (menu.topLevel.length === 0) return base;
    return menu.topLevel.map(
      (node): NavItem => ({
        id: nodeId(node),
        label: node.label,
        href: node.href ?? undefined,
        newTab: node.openNewTab || undefined,
        items: node.children.length > 0 ? node.children.map(toMenuNode) : undefined,
      }),
    );
  }

  const merged = base.map((item) => {
    const extra = menu.underStatic[item.id];
    if (!extra || extra.length === 0) return item;
    return { ...item, items: [...(item.items ?? []), ...extra.map(toMenuNode)] };
  });

  const topLevel = menu.topLevel.map(
    (node): NavItem => ({
      id: nodeId(node),
      label: node.label,
      href: node.href ?? undefined,
      newTab: node.openNewTab || undefined,
      items: node.children.length > 0 ? node.children.map(toMenuNode) : undefined,
    }),
  );

  return [...merged, ...topLevel];
}

export function useCmsNavigation(base: NavItem[]): NavItem[] {
  const menu = useCmsMenu();
  return useMemo(() => mergeNavigation(base, menu), [base, menu]);
}
