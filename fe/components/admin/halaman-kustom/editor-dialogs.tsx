"use client";

import { useMemo, useState, type FormEvent } from "react";
import { formatDate } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { cmsAdminApi, cmsErrorMessage, type CmsAdminPage } from "@/lib/cms-admin-api";
import { CmsModal } from "./cms-modal";
import { MenuPlacementPicker, applyPagePlacement, normalizePlacement, placementFromItem, type MenuPlacement } from "./menu-placement";

export interface PageSettingsChanges {
  title?: string;
  slug?: string;
  description?: string;
}

// ---------- Pengaturan halaman: judul, alamat, deskripsi ----------
export function SettingsDialog({
  page,
  onClose,
  onSubmit,
}: {
  page: CmsAdminPage;
  onClose: () => void;
  // Mengembalikan pesan error, atau null bila berhasil (dialog ditutup oleh pemanggil).
  onSubmit: (changes: PageSettingsChanges) => Promise<string | null>;
}) {
  const [title, setTitle] = useState(page.draft.title);
  const [slug, setSlug] = useState(page.slug);
  const [description, setDescription] = useState(page.draft.description);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slugChanged = slug.trim() !== page.slug;

  // Penempatan di menu navbar: item menu yang menaut ke halaman ini (bila ada).
  const menu = useApi(`cms-menu-page:${page.id}`, () => cmsAdminApi.listMenu());
  const menuItems = useMemo(() => menu.data ?? [], [menu.data]);
  const existingItem = useMemo(() => menuItems.find((item) => item.pageId === page.id) ?? null, [menuItems, page.id]);
  const [editedPlacement, setEditedPlacement] = useState<MenuPlacement | null>(null);
  const placement = editedPlacement ?? placementFromItem(existingItem);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const changes: PageSettingsChanges = {};
    if (title.trim() !== page.draft.title) changes.title = title.trim();
    if (slugChanged) changes.slug = slug.trim();
    if (description.trim() !== page.draft.description) changes.description = description.trim();

    const placementChanged = editedPlacement !== null && !menu.loading;
    if (Object.keys(changes).length === 0 && !placementChanged) {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);

    if (placementChanged) {
      try {
        await applyPagePlacement({
          pageId: page.id,
          pageTitle: title.trim() || page.draft.title,
          placement: normalizePlacement(menuItems, placement, existingItem?.id ?? null),
          existing: existingItem,
        });
      } catch (err) {
        setError(`Penempatan di menu gagal: ${cmsErrorMessage(err)}`);
        setSaving(false);
        return;
      }
      if (Object.keys(changes).length === 0) {
        onClose();
        return;
      }
    }
    const message = await onSubmit(changes);
    if (message) {
      setError(message);
      setSaving(false);
    }
  }

  return (
    <CmsModal onClose={onClose} title="Pengaturan Halaman">
      <form className="cms-form" onSubmit={submit}>
        <label className="aa-field">
          <span>
            Judul halaman <span className="aa-required">*</span>
          </span>
          <input maxLength={200} onChange={(e) => setTitle(e.target.value)} required value={title} />
        </label>
        <label className="aa-field">
          <span>Alamat (slug)</span>
          <input maxLength={100} onChange={(e) => setSlug(e.target.value)} required value={slug} />
          <small className="aa-hint">
            Alamat publik: <code>/halaman/{slug.trim() || "..."}</code>
          </small>
        </label>
        {slugChanged && page.isPublished && (
          <p className="aa-error" role="alert">
            Halaman ini sedang terbit. Mengubah alamat langsung mengubah URL publik; tautan lama ke halaman ini tidak lagi berlaku
            (tidak ada pengalihan otomatis).
          </p>
        )}
        <label className="aa-field">
          <span>
            Deskripsi <small className="aa-hint">— untuk mesin pencari (maks. 300 karakter)</small>
          </span>
          <textarea maxLength={300} onChange={(e) => setDescription(e.target.value)} rows={3} value={description} />
        </label>
        <MenuPlacementPicker
          currentItemId={existingItem?.id ?? null}
          items={menuItems}
          loading={menu.loading}
          onChange={setEditedPlacement}
          pageTitle={title}
          value={placement}
        />
        <p className="aa-page-info">
          Judul dan deskripsi mengikuti draft: tampil ke pengunjung setelah halaman diterbitkan. Alamat (slug) berlaku langsung.
        </p>
        {error && (
          <p className="aa-error" role="alert">
            {error}
          </p>
        )}
        <div className="aa-modal-actions">
          <button className="aa-btn" disabled={saving} onClick={onClose} type="button">
            Batal
          </button>
          <button className="aa-btn aa-btn-primary" disabled={saving || title.trim().length < 2} type="submit">
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </button>
        </div>
      </form>
    </CmsModal>
  );
}

// ---------- Riwayat versi ----------
export function VersionsDialog({
  pageId,
  dirty,
  onClose,
  onRestore,
}: {
  pageId: string;
  dirty: boolean;
  onClose: () => void;
  // Mengembalikan pesan error, atau null bila berhasil.
  onRestore: (versionNo: number) => Promise<string | null>;
}) {
  const versions = useApi(`cms-versions:${pageId}`, () => cmsAdminApi.listVersions(pageId));
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function restore(versionNo: number) {
    const warning = dirty ? " Perubahan di editor yang belum disimpan akan hilang." : "";
    if (
      !window.confirm(
        `Muat versi ${versionNo} ke draft?${warning} Versi ini belum tampil ke pengunjung sebelum Anda menerbitkannya.`,
      )
    ) {
      return;
    }
    setBusy(versionNo);
    setError(null);
    const message = await onRestore(versionNo);
    if (message) {
      setError(message);
      setBusy(null);
    }
  }

  return (
    <CmsModal onClose={onClose} title="Riwayat Versi">
      <p className="aa-page-info">
        Setiap kali halaman diterbitkan, salinannya disimpan di sini (30 versi terakhir). Memulihkan versi hanya memuatnya ke
        draft, belum menerbitkannya.
      </p>
      {versions.error && !versions.data ? (
        <p className="aa-error" role="alert">
          {cmsErrorMessage(versions.error)}
        </p>
      ) : versions.loading && !versions.data ? (
        <p className="aa-empty">Memuat riwayat...</p>
      ) : (versions.data ?? []).length === 0 ? (
        <p className="aa-empty">Belum ada versi. Riwayat muncul setelah halaman pertama kali diterbitkan.</p>
      ) : (
        <ul className="cms-version-list">
          {(versions.data ?? []).map((version) => (
            <li key={version.versionNo}>
              <div>
                <strong>Versi {version.versionNo}</strong>
                <small>{formatDate(version.createdAt)}</small>
                {version.note && <small>Catatan: {version.note}</small>}
              </div>
              <button className="aa-btn aa-btn-sm" disabled={busy !== null} onClick={() => restore(version.versionNo)} type="button">
                {busy === version.versionNo ? "Memuat..." : "Pulihkan ke draft"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="aa-error" role="alert">
          {error}
        </p>
      )}
      <div className="aa-modal-actions">
        <button className="aa-btn" onClick={onClose} type="button">
          Tutup
        </button>
      </div>
    </CmsModal>
  );
}
