"use client";

import { useAdminData, useAdminList } from "@/components/admin/use-admin-data";
import { EmptyState } from "@/components/admin/empty-state";
import { Register } from "@/components/admin/workspace";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { errorMessage, formatDate } from "@/lib/api";
import { useDebouncedValue } from "@/lib/use-api";
import { cmsAdminApi, cmsErrorMessage, type CmsAdminPageSummary, type CmsPageStatus } from "@/lib/cms-admin-api";
import { CmsModal } from "./cms-modal";
import { EMPTY_PLACEMENT, MenuPlacementPicker, applyPagePlacement, normalizePlacement, type MenuPlacement } from "./menu-placement";
import "./halaman-kustom.css";

const PAGE_LIMIT = 10;

function StatusBadge({ page }: { page: CmsAdminPageSummary }) {
  if (!page.isPublished) return <span className="aa-badge aa-badge-draft">Belum tayang</span>;
  if (page.hasUnpublishedChanges) {
    return (
      <span className="aa-badge aa-badge-info" title="Halaman terbit, tetapi ada perubahan Belum tayang yang belum diterbitkan">
        Terbit · ada perubahan
      </span>
    );
  }
  return <span className="aa-badge aa-badge-published">Terbit</span>;
}

// ---------- Dialog buat halaman ----------
function CreatePageDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [placement, setPlacement] = useState<MenuPlacement>(EMPTY_PLACEMENT);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Halaman sudah dibuat tetapi penempatan menunya gagal: dialog tetap terbuka agar admin bisa membuka editor.
  const [createdId, setCreatedId] = useState<string | null>(null);

  const menu = useAdminData("cms-menu-picker", () => cmsAdminApi.listMenu());
  const menuItems = menu.data ?? [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    let page;
    try {
      page = await cmsAdminApi.createPage({
        title: title.trim(),
        ...(slug.trim() ? { slug: slug.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      });
    } catch (err) {
      setError(cmsErrorMessage(err));
      setSaving(false);
      return;
    }

    if (placement.enabled) {
      try {
        await applyPagePlacement({
          pageId: page.id,
          pageTitle: title.trim(),
          placement: normalizePlacement(menuItems, placement),
          existing: null,
        });
      } catch (err) {
        setCreatedId(page.id);
        setError(`Halaman berhasil dibuat, tetapi penempatan di menu gagal: ${cmsErrorMessage(err)} Anda bisa mengaturnya lagi di Pengaturan Halaman.`);
        setSaving(false);
        return;
      }
    }
    router.push(`/admin/halaman-kustom/${page.id}`);
  }

  return (
    <CmsModal onClose={onClose} title="Buat Halaman Baru">
      <form className="cms-form" onSubmit={submit}>
        <label className="aa-field">
          <span>
            Judul halaman <span className="aa-required">*</span>
          </span>
          <input autoFocus maxLength={200} onChange={(e) => setTitle(e.target.value)} required value={title} />
        </label>
        <label className="aa-field">
          <span>
            Alamat halaman <small className="aa-hint">— opsional; kosong = dibuat otomatis dari judul. Hanya huruf kecil, angka, dan tanda hubung.</small>
          </span>
          <input maxLength={100} onChange={(e) => setSlug(e.target.value)} placeholder="contoh: sejarah-singkat" value={slug} />
        </label>
        <label className="aa-field">
          <span>
            Deskripsi <small className="aa-hint">— opsional, untuk mesin pencari (maks. 300 karakter)</small>
          </span>
          <textarea maxLength={300} onChange={(e) => setDescription(e.target.value)} rows={3} value={description} />
        </label>
        <MenuPlacementPicker items={menuItems} loading={menu.loading} onChange={setPlacement} pageTitle={title} value={placement} />
        <p className="aa-page-info">Halaman baru belum tayang. Isinya disusun di editor, lalu diterbitkan saat siap.</p>
        {error && (
          <p className="aa-error" role="alert">
            {error}
          </p>
        )}
        <div className="aa-modal-actions">
          {createdId ? (
            <button className="aa-btn aa-btn-primary" onClick={() => router.push(`/admin/halaman-kustom/${createdId}`)} type="button">
              Buka Editor
            </button>
          ) : (
            <>
              <button className="aa-btn" disabled={saving} onClick={onClose} type="button">
                Batal
              </button>
              <button className="aa-btn aa-btn-primary" disabled={saving || title.trim().length < 2} type="submit">
                {saving ? "Membuat..." : "Buat & Buka Editor"}
              </button>
            </>
          )}
        </div>
      </form>
    </CmsModal>
  );
}

// ---------- Halaman daftar ----------
export function PagesAdmin() {
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim());
  const [status, setStatus] = useState<CmsPageStatus | "">("");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = useAdminList(`cms-pages:${page}:${search}:${status}:${refresh}`, () =>
    cmsAdminApi.listPages({ page, limit: PAGE_LIMIT, search, status }),
  );

  const items = list.data?.items ?? [];
  const pagination = list.data?.pagination;
  const reload = () => setRefresh((n) => n + 1);

  async function remove(item: CmsAdminPageSummary) {
    const warning = item.isPublished ? " Halaman ini sedang terbit dan akan langsung hilang dari website." : "";
    if (
      !window.confirm(
        `Hapus halaman "${item.title}"?${warning} Riwayat versi dan item menu yang menaut ke halaman ini ikut terhapus. Tindakan ini tidak bisa dibatalkan.`,
      )
    ) {
      return;
    }
    setActionError(null);
    try {
      await cmsAdminApi.deletePage(item.id);
      setNotice("Halaman dihapus.");
      if (items.length === 1 && page > 1) setPage(page - 1);
      else reload();
    } catch (err) {
      setActionError(cmsErrorMessage(err));
    }
  }

  return (
    <section className="aa-page" data-module="pages">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Halaman Kustom</h1>
          <p className="aa-subtitle">
            Buat halaman website dari blok (Banner atas, teks, gambar, tombol) tanpa menyentuh kode. Halaman tampil di alamat{" "}
            <code>/halaman/nama-halaman</code> setelah diterbitkan.
          </p>
        </div>
        <div className="cms-header-actions">
          <Link className="aa-btn" href="/admin/halaman-kustom/menu">
            Menu Navigasi
          </Link>
          <button className="aa-btn aa-btn-primary" onClick={() => setCreating(true)} type="button">
            + Buat Halaman
          </button>
        </div>
      </header>

      <div className="aa-filters">
        <input
          aria-label="Cari judul halaman"
          onChange={(e) => {
            setSearchInput(e.target.value);
            setPage(1);
          }}
          placeholder="Cari judul halaman..."
          type="search"
          value={searchInput}
        />
        <select aria-label="Filter status" onChange={(e) => {
            setStatus(e.target.value as CmsPageStatus | "");
            setPage(1);
          }}
          value={status}>
          <option value="">Semua status</option>
          <option value="published">Terbit</option>
          <option value="draft">Belum tayang</option>
        </select>
      </div>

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

      {list.error && !list.data ? (
        <p className="aa-error" role="alert">
          {errorMessage(list.error)}
        </p>
      ) : list.loading && !list.data ? (
        <p aria-live="polite" className="aa-empty">
          Memuat halaman...
        </p>
      ) : items.length === 0 ? (
        <EmptyState filtered={Boolean(searchInput || status)} onAdd={() => setCreating(true)} />
      ) : (
        <Register title="Indeks halaman">
          <div className="aa-table-wrap">
          <table className="aa-table">
            <thead>
              <tr>
                <th>Halaman</th>
                <th>Status</th>
                <th>Diperbarui</th>
                <th aria-label="Aksi" />
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr data-record="" key={item.id}>
                  <td data-label="Halaman">
                    <strong>{item.title}</strong>
                    <small>{item.publicPath}</small>
                  </td>
                  <td data-label="Status">
                    <StatusBadge page={item} />
                  </td>
                  <td data-label="Diperbarui">
                    {formatDate(item.draftUpdatedAt)}
                    {item.publishedAt && <small>Terbit: {formatDate(item.publishedAt)}</small>}
                  </td>
                  <td data-label="Aksi" className="aa-actions">
                    {item.isPublished && (
                      <Link className="aa-link" href={item.publicPath} rel="noopener" target="_blank">
                        Lihat di website
                      </Link>
                    )}
                    <Link className="aa-btn aa-btn-sm aa-btn-primary" href={`/admin/halaman-kustom/${item.id}`}>
                      Edit
                    </Link>
                    <button className="aa-btn aa-btn-sm aa-btn-danger" onClick={() => remove(item)} type="button">
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Register>
      )}

      {pagination && pagination.totalPages > 1 && (
        <nav aria-label="Halaman" className="aa-pagination">
          <button className="aa-btn aa-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)} type="button">
            Sebelumnya
          </button>
          <span>
            Halaman {pagination.page} dari {pagination.totalPages} · {pagination.total} halaman
          </span>
          <button className="aa-btn aa-btn-sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)} type="button">
            Berikutnya
          </button>
        </nav>
      )}

      {creating && <CreatePageDialog onClose={() => setCreating(false)} />}
    </section>
  );
}
