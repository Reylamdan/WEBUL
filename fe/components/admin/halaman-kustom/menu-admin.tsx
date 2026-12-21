"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { globalNavigation } from "@/components/site-shell";
import { errorMessage } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { toDefaultMenuTree } from "@/lib/cms-menu-defaults";
import {
  MENU_MAX_DEPTH,
  STATIC_MENU_PARENT_IDS,
  cmsAdminApi,
  cmsErrorMessage,
  type CmsAdminPageSummary,
  type CmsMenuInput,
  type CmsMenuItem,
} from "@/lib/cms-admin-api";
import { CmsModal } from "./cms-modal";
import { isManagedMenu, locationOf, parentOptions as buildParentOptions, siblingsAt } from "./menu-tree";
import "./halaman-kustom.css";

const MAX_DEPTH = MENU_MAX_DEPTH; // harus sama dengan MENU_LIMITS.MAX_DEPTH di backend

const staticLabel = (id: string) => globalNavigation.find((item) => item.id === id)?.label ?? id;

interface TreeNode {
  item: CmsMenuItem;
  children: TreeNode[];
}

const bySortOrder = (a: CmsMenuItem, b: CmsMenuItem) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);

function buildTree(items: CmsMenuItem[]) {
  const sorted = [...items].sort(bySortOrder);
  const childrenOf = new Map<string, CmsMenuItem[]>();
  for (const item of sorted) {
    if (!item.parentId) continue;
    childrenOf.set(item.parentId, [...(childrenOf.get(item.parentId) ?? []), item]);
  }
  const toNode = (item: CmsMenuItem): TreeNode => ({ item, children: (childrenOf.get(item.id) ?? []).map(toNode) });

  const top = sorted.filter((item) => !item.parentId && !item.staticParentId).map(toNode);
  const statics = STATIC_MENU_PARENT_IDS.map((id) => ({
    id,
    label: staticLabel(id),
    nodes: sorted.filter((item) => !item.parentId && item.staticParentId === id).map(toNode),
  })).filter((group) => group.nodes.length > 0);

  return { sorted, top, statics };
}

function descendantIds(id: string, items: CmsMenuItem[]): Set<string> {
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

// ---------- Dialog tambah / ubah item ----------
type TargetKind = "page" | "link" | "none";

function MenuItemDialog({
  item,
  items,
  pages,
  onClose,
  onSaved,
}: {
  item: CmsMenuItem | null; // null = item baru
  items: CmsMenuItem[];
  pages: CmsAdminPageSummary[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [label, setLabel] = useState(item?.label ?? "");
  const [kind, setKind] = useState<TargetKind>(item ? (item.pageId ? "page" : item.href ? "link" : "none") : "page");
  const [pageId, setPageId] = useState(item?.pageId ?? "");
  const [href, setHref] = useState(item?.href ?? "");
  const initialLocation = locationOf(item);
  const [location, setLocation] = useState(initialLocation);
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(item?.isVisible ?? true);
  const [openNewTab, setOpenNewTab] = useState(item?.openNewTab ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tujuan induk (menjorok sesuai tingkat) dan saudara untuk pilihan "Sebelum ...".
  const parentChoices = useMemo(() => buildParentOptions(items, item?.id), [items, item]);
  const siblings = useMemo(() => siblingsAt(items, location, item?.id), [items, location, item]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (kind === "page" && !pageId) return setError("Pilih halaman tujuan.");
    if (kind === "link" && !href.trim()) return setError("Isi tautan tujuan.");

    const input: CmsMenuInput = {
      label: label.trim(),
      pageId: kind === "page" ? pageId : null,
      href: kind === "link" ? href.trim() : null,
      parentId: location.startsWith("item:") ? location.slice(5) : null,
      staticParentId: location.startsWith("static:") ? location.slice(7) : null,
      // Posisi: item baru selalu dikirim; item lama hanya bila lokasi berubah atau posisi dipilih.
      ...(!item || location !== initialLocation || beforeId ? { beforeId } : {}),
      isVisible,
      openNewTab,
    };

    setSaving(true);
    try {
      if (item) await cmsAdminApi.updateMenuItem(item.id, input);
      else await cmsAdminApi.createMenuItem(input);
      onSaved(item ? "Item menu diperbarui." : "Item menu ditambahkan.");
    } catch (err) {
      setError(cmsErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <CmsModal onClose={onClose} title={item ? "Ubah Item Menu" : "Tambah Item Menu"}>
      <form className="cms-form" onSubmit={submit}>
        <label className="aa-field">
          <span>
            Teks menu <span className="aa-required">*</span>
          </span>
          <input autoFocus maxLength={80} onChange={(e) => setLabel(e.target.value)} required value={label} />
        </label>

        <fieldset className="cms-fieldset">
          <legend>Tujuan</legend>
          <label className="cms-radio">
            <input checked={kind === "page"} name="kind" onChange={() => setKind("page")} type="radio" /> Halaman kustom
          </label>
          <label className="cms-radio">
            <input checked={kind === "link"} name="kind" onChange={() => setKind("link")} type="radio" /> Tautan (path atau URL)
          </label>
          <label className="cms-radio">
            <input checked={kind === "none"} name="kind" onChange={() => setKind("none")} type="radio" /> Tanpa tautan (hanya induk dropdown)
          </label>
        </fieldset>

        {kind === "page" && (
          <label className="aa-field">
            <span>Halaman</span>
            <select onChange={(e) => setPageId(e.target.value)} value={pageId}>
              <option value="">— pilih halaman —</option>
              {pages.map((page) => (
                <option key={page.id} value={page.id}>
                  {page.title} {page.isPublished ? "" : "(draft)"}
                </option>
              ))}
            </select>
            <small className="aa-hint">Item baru tampil di website setelah halamannya diterbitkan. Menampilkan 50 halaman terbaru.</small>
          </label>
        )}
        {kind === "link" && (
          <label className="aa-field">
            <span>Tautan</span>
            <input maxLength={500} onChange={(e) => setHref(e.target.value)} placeholder="/akademik atau https://contoh.ac.id" value={href} />
            <small className="aa-hint">Path internal (diawali /) atau alamat https://. Tautan lain ditolak.</small>
          </label>
        )}

        <label className="aa-field">
          <span>Masuk ke menu</span>
          <select
            onChange={(e) => {
              setLocation(e.target.value);
              setBeforeId(null);
            }}
            value={parentChoices.some((option) => option.value === location) ? location : "top"}
          >
            {parentChoices
              .filter((option) => !option.group)
              .map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            {[...new Set(parentChoices.filter((option) => option.group).map((option) => option.group))].map((group) => (
              <optgroup key={group} label={group}>
                {parentChoices
                  .filter((option) => option.group === group)
                  .map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <small className="aa-hint">Maksimal {MAX_DEPTH} tingkat. Pilih menu induknya untuk memindahkan item ini.</small>
        </label>
        <label className="aa-field">
          <span>Urutan</span>
          <select onChange={(e) => setBeforeId(e.target.value || null)} value={beforeId ?? ""}>
            <option value="">{item && location === initialLocation ? "Tidak diubah" : "Paling akhir"}</option>
            {siblings.map((sibling) => (
              <option key={sibling.id} value={sibling.id}>
                Sebelum: {sibling.label}
              </option>
            ))}
          </select>
        </label>
        {item?.isBuiltin && (
          <p className="aa-hint">
            Ini menu bawaan website. Mengubah teks atau tautan di sini langsung mengubah navbar.
          </p>
        )}

        <label className="cms-check">
          <input checked={isVisible} onChange={(e) => setIsVisible(e.target.checked)} type="checkbox" /> Tampilkan di menu
        </label>
        <label className="cms-check">
          <input checked={openNewTab} onChange={(e) => setOpenNewTab(e.target.checked)} type="checkbox" /> Buka di tab baru
        </label>

        {error && (
          <p className="aa-error" role="alert">
            {error}
          </p>
        )}
        <div className="aa-modal-actions">
          <button className="aa-btn" disabled={saving} onClick={onClose} type="button">
            Batal
          </button>
          <button className="aa-btn aa-btn-primary" disabled={saving || label.trim().length < 1} type="submit">
            {saving ? "Menyimpan..." : item ? "Simpan Perubahan" : "Tambah Item"}
          </button>
        </div>
      </form>
    </CmsModal>
  );
}

// ---------- Halaman pengelola menu ----------
export function MenuAdmin() {
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<CmsMenuItem | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const menu = useApi(`cms-menu-admin:${refresh}`, () => cmsAdminApi.listMenu());
  const pages = useApi("cms-menu-pages", () => cmsAdminApi.listPages({ limit: 50 }));

  const items = useMemo(() => menu.data ?? [], [menu.data]);
  const tree = useMemo(() => buildTree(items), [items]);
  const reload = () => setRefresh((n) => n + 1);
  const managed = isManagedMenu(items);
  const [syncing, setSyncing] = useState(false);

  // Menyalin menu bawaan website ke database (aman diulang: hanya menambah yang belum ada).
  async function syncDefaults(confirmText: string, successText: (inserted: number) => string) {
    if (!window.confirm(confirmText)) return;
    setActionError(null);
    setSyncing(true);
    try {
      const result = await cmsAdminApi.syncDefaultMenu(toDefaultMenuTree(globalNavigation));
      setNotice(successText(result.inserted));
      reload();
    } catch (err) {
      setActionError(cmsErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  }

  async function run(action: () => Promise<unknown>, success: string) {
    setActionError(null);
    try {
      await action();
      setNotice(success);
      reload();
    } catch (err) {
      setActionError(cmsErrorMessage(err));
    }
  }

  function move(item: CmsMenuItem, direction: -1 | 1) {
    const siblings = tree.sorted.filter((s) => s.parentId === item.parentId && s.staticParentId === item.staticParentId);
    const index = siblings.findIndex((s) => s.id === item.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;
    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    void run(
      () =>
        cmsAdminApi.reorderMenu(
          reordered.map((s, position) => ({ id: s.id, parentId: s.parentId, staticParentId: s.staticParentId, sortOrder: position })),
        ),
      "Urutan menu disimpan.",
    );
  }

  function remove(item: CmsMenuItem) {
    const childCount = descendantIds(item.id, items).size;
    const extra = childCount > 0 ? ` ${childCount} item di bawahnya ikut terhapus.` : "";
    const builtinNote = item.isBuiltin
      ? " Ini menu bawaan: hanya hilang dari navbar, halamannya tetap ada di alamatnya dan menunya bisa dipulihkan lewat tombol \"Pulihkan menu bawaan\"."
      : "";
    if (!window.confirm(`Hapus item menu "${item.label}"?${extra}${builtinNote}`)) return;
    void run(() => cmsAdminApi.deleteMenuItem(item.id), "Item menu dihapus.");
  }

  const renderNodes = (nodes: TreeNode[], siblingsCount: number[], depth: number) =>
    nodes.map((node, index) => {
      const { item } = node;
      const destination = item.page
        ? `Halaman: ${item.page.title}`
        : item.href
          ? `Tautan: ${item.href}`
          : "Induk dropdown (tanpa tautan)";
      return (
        <li key={item.id}>
          <div className="cms-menu-row" style={{ paddingLeft: 12 + depth * 24 }}>
            <div className="cms-menu-info">
              <strong>
                {item.label} {item.isBuiltin && <span className="aa-badge">Bawaan</span>}
              </strong>
              <small>{destination}</small>
              {item.page && item.page.status !== "published" && (
                <small className="cms-menu-warn">Halaman belum diterbitkan — item belum tampil di website.</small>
              )}
              {!item.isVisible && <small className="cms-menu-warn">Disembunyikan dari menu.</small>}
            </div>
            <div className="cms-menu-actions">
              <button aria-label={`Naikkan ${item.label}`} className="aa-btn aa-btn-sm" disabled={index === 0} onClick={() => move(item, -1)} type="button">
                ▲
              </button>
              <button
                aria-label={`Turunkan ${item.label}`}
                className="aa-btn aa-btn-sm"
                disabled={index === siblingsCount[0] - 1}
                onClick={() => move(item, 1)}
                type="button"
              >
                ▼
              </button>
              <button
                className="aa-btn aa-btn-sm"
                onClick={() => void run(() => cmsAdminApi.updateMenuItem(item.id, { isVisible: !item.isVisible }), item.isVisible ? "Item disembunyikan." : "Item ditampilkan.")}
                type="button"
              >
                {item.isVisible ? "Sembunyikan" : "Tampilkan"}
              </button>
              <button className="aa-btn aa-btn-sm" onClick={() => setEditing(item)} type="button">
                Ubah
              </button>
              <button className="aa-btn aa-btn-sm aa-btn-danger" onClick={() => remove(item)} type="button">
                Hapus
              </button>
            </div>
          </div>
          {node.children.length > 0 && <ul className="cms-menu-list">{renderNodes(node.children, [node.children.length], depth + 1)}</ul>}
        </li>
      );
    });

  return (
    <section className="aa-page">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Menu Navigasi</h1>
          <p className="aa-subtitle">
            {managed
              ? "Atur seluruh navbar website: ubah nama, pindahkan ke menu lain, urutkan, sembunyikan, atau hapus. Perubahan langsung terlihat di website."
              : "Tambahkan halaman kustom atau tautan ke navbar website. Menu bawaan belum bisa diubah; aktifkan pengelolaan penuh di bawah untuk mengatur seluruhnya."}
          </p>
        </div>
        <div className="cms-header-actions">
          <Link className="aa-btn" href="/admin/halaman-kustom">
            ← Halaman Kustom
          </Link>
          {managed && (
            <button
              className="aa-btn"
              disabled={syncing}
              onClick={() =>
                void syncDefaults(
                  "Kembalikan item menu bawaan yang sudah dihapus? Item yang masih ada tidak diubah.",
                  (n) => (n > 0 ? `${n} item menu bawaan dipulihkan.` : "Semua menu bawaan sudah ada."),
                )
              }
              type="button"
            >
              Pulihkan menu bawaan
            </button>
          )}
          <button className="aa-btn aa-btn-primary" onClick={() => setEditing("new")} type="button">
            + Tambah Item
          </button>
        </div>
      </header>

      {!menu.loading && menu.data && !managed && (
        <div className="aa-card-box">
          <h2 className="aa-section-title">Kelola seluruh navbar</h2>
          <p className="aa-hint">
            Saat ini menu bawaan (Beranda, Profil, Akademik, dst.) masih tertulis di kode dan tidak bisa diubah dari sini. Aktifkan
            pengelolaan penuh agar semua item bisa diubah namanya, dipindah, diurutkan, disembunyikan, atau dihapus. Item buatan Anda
            yang sudah ada tetap dipertahankan dan dipindahkan ke dropdown yang sama. Tampilan website tidak berubah sampai Anda
            mengubahnya.
          </p>
          <button
            className="aa-btn aa-btn-primary"
            disabled={syncing}
            onClick={() =>
              void syncDefaults(
                "Aktifkan pengelolaan penuh navbar? Menu bawaan akan disalin agar bisa diatur dari halaman ini. Tampilan website tidak berubah.",
                (n) => `Pengelolaan penuh aktif: ${n} item menu bawaan siap diatur.`,
              )
            }
            type="button"
          >
            {syncing ? "Memproses..." : "Aktifkan pengelolaan penuh navbar"}
          </button>
        </div>
      )}

      {notice && (
        <p aria-live="polite" className="aa-notice" onClick={() => setNotice(null)} role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="aa-error" role="alert">
          {actionError}
        </p>
      )}

      {menu.error && !menu.data ? (
        <p className="aa-error" role="alert">
          {errorMessage(menu.error)}
        </p>
      ) : menu.loading && !menu.data ? (
        <p aria-live="polite" className="aa-empty">
          Memuat menu...
        </p>
      ) : items.length === 0 ? (
        <p className="aa-empty">Belum ada item menu buatan. Klik &quot;Tambah Item&quot; untuk menambahkan yang pertama.</p>
      ) : (
        <div className="cms-menu-groups">
          {tree.top.length > 0 && (
            <div className="aa-card-box">
              <h2 className="aa-section-title">{managed ? "Struktur navbar" : "Tingkat atas (setelah menu bawaan)"}</h2>
              <ul className="cms-menu-list">{renderNodes(tree.top, [tree.top.length], 0)}</ul>
            </div>
          )}
          {tree.statics.map((group) => (
            <div className="aa-card-box" key={group.id}>
              <h2 className="aa-section-title">Di dalam dropdown: {group.label}</h2>
              <ul className="cms-menu-list">{renderNodes(group.nodes, [group.nodes.length], 0)}</ul>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <MenuItemDialog
          item={editing === "new" ? null : editing}
          items={items}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setNotice(message);
            setEditing(null);
            reload();
          }}
          pages={pages.data?.items ?? []}
        />
      )}
    </section>
  );
}
