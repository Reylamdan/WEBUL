"use client";

import { FocusMode } from "@/components/admin/workspace";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApi } from "@/lib/use-api";
import type { CmsBlock } from "@/lib/cms-api";
import {
  CmsApiError,
  cmsAdminApi,
  cmsErrorMessage,
  type CmsAdminPage,
  type CmsErrorDetail,
} from "@/lib/cms-admin-api";
import { SettingsDialog, VersionsDialog, type PageSettingsChanges } from "./editor-dialogs";
import { EditorToolbar, type EditorToolbarModel } from "./editor-toolbar";
import "./halaman-kustom.css";

// Puck hanya berjalan di browser, jadi dimuat tanpa SSR.
const PuckCanvas = dynamic(() => import("./puck-canvas"), {
  ssr: false,
  loading: () => <p className="aa-empty">Memuat editor...</p>,
});

// Hanya type + props yang disimpan; imageUrl (hiasan dari server) tidak ikut.
const snapshotOf = (blocks: CmsBlock[]) =>
  JSON.stringify(
    blocks.map((block) => {
      const { imageUrl, ...props } = block.props as unknown as Record<string, unknown>;
      void imageUrl;
      return { type: block.type, props };
    }),
  );

function EditorSession({ initialPage, onReload }: { initialPage: CmsAdminPage; onReload: () => void }) {
  const [page, setPage] = useState(initialPage);
  const pageRef = useRef(initialPage);

  // Blok yang menjadi isi AWAL kanvas Puck; berubah saat memulihkan versi atau halaman disembunyikan.
  const [initialBlocks, setInitialBlocks] = useState<CmsBlock[]>(initialPage.draft.blocks);
  const [editorKey, setEditorKey] = useState(0);
  const blocksRef = useRef<CmsBlock[]>(initialPage.draft.blocks);
  const savedSnapshotRef = useRef(snapshotOf(initialPage.draft.blocks));

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const busyRef = useRef(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<CmsErrorDetail[]>([]);
  const [conflict, setConflict] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);

  // Next (cacheComponents) menyembunyikan halaman lama, bukan membuangnya. Iframe Puck tidak aman
  // dipakai ulang, jadi kanvas dilepas saat halaman disembunyikan dan dipasang baru saat tampil lagi.
  const [canvasReady, setCanvasReady] = useState(false);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sengaja: pasang ulang kanvas setiap halaman tampil
    setCanvasReady(true);
    return () => {
      const unsaved = snapshotOf(blocksRef.current) !== savedSnapshotRef.current;
      setInitialBlocks(unsaved ? blocksRef.current : pageRef.current.draft.blocks);
      setCanvasReady(false);
    };
  }, []);

  // Peringatan bawaan browser saat menutup/memuat ulang tab dengan perubahan yang belum disimpan.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const commitPage = (next: CmsAdminPage) => {
    pageRef.current = next;
    setPage(next);
  };

  const isDirtyNow = () => snapshotOf(blocksRef.current) !== savedSnapshotRef.current;

  const clearMessages = () => {
    setNotice(null);
    setError(null);
    setProblems([]);
  };

  const reportError = (err: unknown) => {
    if (err instanceof CmsApiError && err.code === "PAGE_CONFLICT") setConflict(true);
    setError(cmsErrorMessage(err));
  };

  const handleBlocksChange = (blocks: CmsBlock[]) => {
    blocksRef.current = blocks;
    setDirty(snapshotOf(blocks) !== savedSnapshotRef.current);
  };

  // Menyimpan blok ke DRAFT. Mengembalikan halaman terbaru bila berhasil.
  async function save(): Promise<CmsAdminPage | null> {
    const sent = blocksRef.current;
    const snapshot = snapshotOf(sent);
    try {
      const updated = await cmsAdminApi.updatePage(pageRef.current.id, {
        updatedAt: pageRef.current.updatedAt,
        blocks: JSON.parse(snapshot) as CmsBlock[],
      });
      commitPage(updated);
      savedSnapshotRef.current = snapshot;
      setDirty(snapshotOf(blocksRef.current) !== snapshot);
      return updated;
    } catch (err) {
      reportError(err);
      return null;
    }
  }

  async function handleSave() {
    if (busyRef.current) return;
    busyRef.current = true;
    clearMessages();
    setSaving(true);
    try {
      if (await save()) setNotice("Draft disimpan. Belum tampil ke pengunjung sebelum diterbitkan.");
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (busyRef.current) return;
    busyRef.current = true;
    clearMessages();
    setPublishing(true);
    try {
      let current = pageRef.current;
      if (isDirtyNow()) {
        const saved = await save();
        if (!saved) return;
        current = saved;
      }
      const result = await cmsAdminApi.publishPage(current.id, { updatedAt: current.updatedAt });
      commitPage(result.page);
      setNotice(result.warning ?? "Halaman diterbitkan dan sudah tampil ke pengunjung.");
    } catch (err) {
      if (err instanceof CmsApiError && err.code === "PAGE_NOT_PUBLISHABLE") {
        setError("Halaman belum bisa diterbitkan. Lengkapi bagian berikut lalu coba lagi:");
        setProblems(err.details);
      } else {
        reportError(err);
      }
    } finally {
      busyRef.current = false;
      setPublishing(false);
    }
  }

  async function handleUnpublish() {
    if (busyRef.current) return;
    if (!window.confirm("Tarik halaman dari publik? Halaman kembali menjadi draft dan langsung tidak bisa dibuka pengunjung.")) return;
    busyRef.current = true;
    clearMessages();
    try {
      commitPage(await cmsAdminApi.unpublishPage(pageRef.current.id));
      setNotice("Halaman ditarik dari publik dan kembali menjadi draft.");
    } catch (err) {
      reportError(err);
    } finally {
      busyRef.current = false;
    }
  }

  async function handleSettings(changes: PageSettingsChanges): Promise<string | null> {
    try {
      const updated = await cmsAdminApi.updatePage(pageRef.current.id, { updatedAt: pageRef.current.updatedAt, ...changes });
      commitPage(updated);
      setSettingsOpen(false);
      clearMessages();
      setNotice("Pengaturan halaman disimpan.");
      return null;
    } catch (err) {
      if (err instanceof CmsApiError && err.code === "PAGE_CONFLICT") setConflict(true);
      return cmsErrorMessage(err);
    }
  }

  async function handleRestore(versionNo: number): Promise<string | null> {
    try {
      const restored = await cmsAdminApi.restoreVersion(pageRef.current.id, {
        updatedAt: pageRef.current.updatedAt,
        versionNo,
      });
      commitPage(restored);
      blocksRef.current = restored.draft.blocks;
      savedSnapshotRef.current = snapshotOf(restored.draft.blocks);
      setInitialBlocks(restored.draft.blocks);
      setEditorKey((key) => key + 1); // remount kanvas agar memuat isi versi yang dipulihkan
      setDirty(false);
      setVersionsOpen(false);
      clearMessages();
      setNotice(`Versi ${versionNo} dimuat ke draft. Terbitkan agar tampil ke pengunjung.`);
      return null;
    } catch (err) {
      if (err instanceof CmsApiError && err.code === "PAGE_CONFLICT") setConflict(true);
      return cmsErrorMessage(err);
    }
  }

  const toolbar: EditorToolbarModel = {
    dirty,
    saving,
    publishing,
    isPublished: page.isPublished,
    publicPath: page.publicPath,
    onSave: handleSave,
    onPublish: handlePublish,
    onUnpublish: handleUnpublish,
    onOpenSettings: () => setSettingsOpen(true),
    onOpenVersions: () => setVersionsOpen(true),
  };

  return (
    <section className="cms-editor-page">
      <header className="cms-editor-top">
        <FocusMode />
        <Link className="aa-btn aa-btn-sm" href="/admin/halaman-kustom">
          ← Daftar Halaman
        </Link>
        <div className="cms-editor-heading">
          <h1 className="cms-editor-title">{page.draft.title}</h1>
          <span className="cms-editor-path">{page.publicPath}</span>
        </div>
        {page.isPublished ? (
          page.hasUnpublishedChanges ? (
            <span className="aa-badge aa-badge-info">Terbit · ada perubahan belum diterbitkan</span>
          ) : (
            <span className="aa-badge aa-badge-published">Terbit</span>
          )
        ) : (
          <span className="aa-badge aa-badge-draft">Draft</span>
        )}
      </header>

      {conflict && (
        <div className="aa-error" role="alert">
          Halaman ini sudah diubah di tempat lain (mungkin tab atau admin utama lain). Simpan tidak lagi aman.
          <button
            className="aa-btn aa-btn-sm"
            onClick={() => {
              if (!isDirtyNow() || window.confirm("Perubahan di editor yang belum disimpan akan hilang. Muat ulang halaman?")) onReload();
            }}
            type="button"
          >
            Muat ulang halaman
          </button>
        </div>
      )}
      {notice && (
        <p aria-live="polite" className="aa-notice" onClick={() => setNotice(null)} role="status">
          {notice}
        </p>
      )}
      {error && !conflict && (
        <div className="aa-error" role="alert">
          {error}
          {problems.length > 0 && (
            <ul className="cms-problems">
              {problems.map((problem, index) => (
                <li key={`${problem.blockId ?? "halaman"}:${problem.field ?? index}:${index}`}>{problem.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <EditorToolbar model={toolbar} />

      <div className="cms-editor-canvas">
        {canvasReady && (
          <PuckCanvas
            initialBlocks={initialBlocks}
            key={editorKey}
            onBlocksChange={handleBlocksChange}
            pageId={page.id}
            title={page.draft.title}
          />
        )}
      </div>

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} onSubmit={handleSettings} page={page} />}
      {versionsOpen && (
        <VersionsDialog dirty={dirty} onClose={() => setVersionsOpen(false)} onRestore={handleRestore} pageId={page.id} />
      )}
    </section>
  );
}

// Memuat halaman dari server, lalu menyerahkan ke sesi editor. Key berubah saat "muat ulang".
export function PageEditor({ pageId }: { pageId: string }) {
  const [reloadKey, setReloadKey] = useState(0);
  const load = useApi(`cms-page:${pageId}:${reloadKey}`, () => cmsAdminApi.getPage(pageId));

  if (load.error && !load.loading) {
    const notFound = load.error instanceof CmsApiError && load.error.status === 404;
    return (
      <section className="aa-page">
        <p className="aa-error" role="alert">
          {notFound ? "Halaman tidak ditemukan. Mungkin sudah dihapus." : cmsErrorMessage(load.error)}
        </p>
        <div>
          <Link className="aa-btn" href="/admin/halaman-kustom">
            ← Kembali ke daftar halaman
          </Link>
        </div>
      </section>
    );
  }

  if (load.loading || !load.data) {
    return (
      <p aria-live="polite" className="aa-empty">
        Memuat halaman...
      </p>
    );
  }

  return <EditorSession initialPage={load.data} key={`${load.data.id}:${reloadKey}`} onReload={() => setReloadKey((n) => n + 1)} />;
}