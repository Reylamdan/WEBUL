"use client";

// Bilah aksi editor halaman: satu baris di atas kanvas.
export interface EditorToolbarModel {
  dirty: boolean;
  saving: boolean;
  publishing: boolean;
  isPublished: boolean;
  publicPath: string;
  onSave: () => void;
  onPublish: () => void;
  onUnpublish: () => void;
  onOpenSettings: () => void;
  onOpenVersions: () => void;
}

export function EditorToolbar({ model }: { model: EditorToolbarModel }) {
  const busy = model.saving || model.publishing;
  const state = model.saving ? "Menyimpan..." : model.dirty ? "Ada perubahan belum disimpan" : "Semua perubahan tersimpan";

  return (
    <div className="cms-toolbar" role="toolbar" aria-label="Aksi halaman">
      <span aria-live="polite" className={`cms-save-state${model.dirty ? " is-dirty" : ""}`}>
        {state}
      </span>
      <div className="cms-toolbar-buttons">
        <button className="aa-btn aa-btn-sm" onClick={model.onOpenSettings} type="button">
          Pengaturan
        </button>
        <button className="aa-btn aa-btn-sm" onClick={model.onOpenVersions} type="button">
          Riwayat
        </button>
        {model.isPublished && (
          <a className="aa-btn aa-btn-sm" href={model.publicPath} rel="noopener" target="_blank">
            Lihat
          </a>
        )}
        {model.isPublished && (
          <button className="aa-btn aa-btn-sm" disabled={busy} onClick={model.onUnpublish} type="button">
            Tarik dari publik
          </button>
        )}
        <button className="aa-btn aa-btn-sm" disabled={busy || !model.dirty} onClick={model.onSave} type="button">
          Simpan Draft
        </button>
        <button className="aa-btn aa-btn-sm aa-btn-primary" disabled={busy} onClick={model.onPublish} type="button">
          {model.publishing ? "Menerbitkan..." : model.isPublished ? "Terbitkan Perubahan" : "Terbitkan"}
        </button>
      </div>
    </div>
  );
}
