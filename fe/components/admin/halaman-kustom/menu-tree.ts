import { globalNavigation } from "@/components/site-shell";
import { MENU_MAX_DEPTH, type CmsMenuItem } from "@/lib/cms-admin-api";

// Fungsi bantu pohon menu untuk halaman Menu Navigasi dan pemilih "Letakkan di menu".

export const bySortOrder = (a: CmsMenuItem, b: CmsMenuItem) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);

export const staticLabel = (id: string) => globalNavigation.find((item) => item.id === id)?.label ?? id;

// true bila navbar sudah dikelola penuh (menu bawaan sudah disalin ke database).
export const isManagedMenu = (items: CmsMenuItem[]) => items.some((item) => item.isBuiltin);

export interface TreeNode {
  item: CmsMenuItem;
  children: TreeNode[];
}

export function buildForest(items: CmsMenuItem[]): TreeNode[] {
  const sorted = [...items].sort(bySortOrder);
  const childrenOf = new Map<string, CmsMenuItem[]>();
  for (const item of sorted) {
    if (!item.parentId) continue;
    childrenOf.set(item.parentId, [...(childrenOf.get(item.parentId) ?? []), item]);
  }
  const toNode = (item: CmsMenuItem): TreeNode => ({ item, children: (childrenOf.get(item.id) ?? []).map(toNode) });
  return sorted.filter((item) => !item.parentId && !item.staticParentId).map(toNode);
}

export function depthOf(item: CmsMenuItem, byId: Map<string, CmsMenuItem>): number {
  let depth = 1;
  let current: CmsMenuItem | undefined = item;
  while (current?.parentId) {
    current = byId.get(current.parentId);
    depth += 1;
    if (depth > MENU_MAX_DEPTH + 2) break;
  }
  return depth;
}

export function descendantIds(id: string, items: CmsMenuItem[]): Set<string> {
  const found = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const item of items) {
      if (item.parentId === current && !found.has(item.id)) {
        found.add(item.id);
        queue.push(item.id);
      }
    }
  }
  return found;
}

// Tinggi subpohon (1 = tanpa anak). Dipakai agar memindahkan item tidak melewati batas kedalaman.
export function subtreeHeight(id: string, items: CmsMenuItem[]): number {
  const children = items.filter((item) => item.parentId === id);
  return children.length === 0 ? 1 : 1 + Math.max(...children.map((child) => subtreeHeight(child.id, items)));
}

export interface ParentOption {
  value: string; // "top" | `item:<id>` | `static:<id>`
  label: string;
  group?: string;
}

// Daftar tujuan induk yang boleh dipilih, berurutan sesuai tampilan navbar dan menjorok per tingkat.
// `movingId`: item yang sedang dipindah (dirinya dan turunannya tidak boleh jadi induk, dan kedalaman
// hasil pindah tidak boleh melebihi batas).
export function parentOptions(items: CmsMenuItem[], movingId?: string | null): ParentOption[] {
  const managed = isManagedMenu(items);
  const byId = new Map(items.map((entry) => [entry.id, entry]));
  const blocked = movingId ? new Set([movingId, ...descendantIds(movingId, items)]) : new Set<string>();
  const height = movingId ? subtreeHeight(movingId, items) : 1;
  const options: ParentOption[] = [
    { value: "top", label: managed ? "Menu utama (tingkat atas navbar)" : "Tingkat atas (setelah menu bawaan)" },
  ];

  if (!managed) {
    for (const id of ["profil", "akademik", "pmb", "lppm", "kehidupan", "alumni", "lpm", "laporan"]) {
      options.push({ value: `static:${id}`, label: staticLabel(id), group: "Di dalam dropdown menu bawaan" });
    }
  }

  const walk = (nodes: TreeNode[], level: number) => {
    for (const node of nodes) {
      const { item } = node;
      if (!blocked.has(item.id) && depthOf(item, byId) + height <= MENU_MAX_DEPTH) {
        options.push({
          value: `item:${item.id}`,
          label: `${"\u00A0\u00A0\u00A0".repeat(level)}${level > 0 ? "└ " : ""}${item.label}`,
          group: managed ? undefined : "Di bawah item menu buatan",
        });
      }
      if (!blocked.has(item.id)) walk(node.children, level + 1);
    }
  };
  walk(buildForest(items), 0);
  return options;
}

export const parseLocation = (value: string) => ({
  parentId: value.startsWith("item:") ? value.slice(5) : null,
  staticParentId: value.startsWith("static:") ? value.slice(7) : null,
});

export const locationOf = (item: Pick<CmsMenuItem, "parentId" | "staticParentId"> | null | undefined) =>
  item?.parentId ? `item:${item.parentId}` : item?.staticParentId ? `static:${item.staticParentId}` : "top";

// Saudara (item sekelompok) pada sebuah lokasi, berurutan; dipakai untuk pilihan "Sebelum ...".
export function siblingsAt(items: CmsMenuItem[], location: string, excludeId?: string | null): CmsMenuItem[] {
  const { parentId, staticParentId } = parseLocation(location);
  return [...items]
    .filter((item) => item.id !== excludeId && (item.parentId ?? null) === parentId && (item.staticParentId ?? null) === staticParentId)
    .sort(bySortOrder);
}
