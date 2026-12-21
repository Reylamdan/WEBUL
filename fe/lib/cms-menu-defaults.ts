import type { MenuNode, NavItem } from "@/components/site-shell";
import type { CmsDefaultMenuNode } from "@/lib/cms-admin-api";

// Mengubah menu bawaan di kode (globalNavigation) menjadi pohon yang dikirim ke backend. Kunci tiap item
// = jalur id dipisah titik (mis. "profil.sejarah"), karena id yang sama bisa dipakai di cabang berbeda
// (contoh: "akreditasi" ada di Profil dan Akademik). Kunci ini tetap, jadi "Pulihkan menu bawaan"
// mengenali item mana yang sudah ada.
export function toDefaultMenuTree(navigation: NavItem[]): CmsDefaultMenuNode[] {
  const convert = (node: { id: string; label: string; href?: string }, children: MenuNode[] | undefined, parentKey: string): CmsDefaultMenuNode => {
    const key = parentKey ? `${parentKey}.${node.id}` : node.id;
    return {
      key,
      label: node.label,
      href: node.href ?? null,
      ...(children && children.length > 0 ? { children: children.map((child) => convert(child, child.children, key)) } : {}),
    };
  };
  return navigation.map((item) => convert(item, item.items, ""));
}
