"use client";

import { Register } from "@/components/admin/workspace";
import { useEffect, useId, useMemo, useState } from "react";
import { errorMessage } from "@/lib/api";
import {
  homepageAdminApi,
  type AdminHomepagePartner,
  type PublishStatus,
} from "@/lib/homepage-admin-api";
import { ConfirmDelete, INPUT_STYLE, ModalFrame, StatusRadios, TextField, formatFileSize } from "./shared";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function validateImage(file: File | null): string | null {
  if (!file) return null;
  if (!/\.(jpe?g|png|webp)$/i.test(file.name)) return "Format logo harus JPG, PNG, atau WebP.";
  if (file.size > MAX_IMAGE_BYTES) return "Ukuran logo maksimal 5 MB.";
  return null;
}

function PartnerModal({
  item,
  onClose,
  onSaved,
}: {
  item: AdminHomepagePartner | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const uid = useId();
  const [name, setName] = useState(item?.name ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(item?.websiteUrl ?? "");
  const [sortOrder, setSortOrder] = useState<number>(item?.sortOrder ?? 0);
  const [status, setStatus] = useState<PublishStatus>(item?.status ?? "draft");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = preview ?? (removeLogo ? null : item?.logoUrl ?? null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Nama mitra wajib diisi.");
    const trimmedUrl = websiteUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      return setError("Website mitra harus diawali http:// atau https://.");
    }
    const imageError = validateImage(file);
    if (imageError) return setError(imageError);

    setSaving(true);
    setError(null);

    const fields = {
      name: name.trim(),
      websiteUrl: trimmedUrl,
      sortOrder: Number(sortOrder) || 0,
    };
    let id = item?.id ?? null;

    try {
      if (item) {
        setStep("Memperbarui data mitra...");
        await homepageAdminApi.updatePartner(item.id, { ...fields, status });
      } else {
        setStep("Menyimpan data mitra...");
        const created = await homepageAdminApi.createPartner({
          ...fields,
          status: file ? "draft" : status,
        });
        id = created.id;
      }

      if (id && file) {
        setStep("Mengunggah logo ke Google Drive...");
        try {
          await homepageAdminApi.uploadPartnerLogo(id, file);
        } catch (uploadErr) {
          onSaved(
            `Data mitra tersimpan, tetapi logo gagal diunggah: ${errorMessage(uploadErr)} Silakan unggah ulang dari daftar.`
          );
          onClose();
          return;
        }
        if (!item && status === "published") {
          setStep("Mempublikasikan...");
          await homepageAdminApi.updatePartner(id, { status: "published" });
        }
      } else if (id && item && removeLogo && item.logoUrl) {
        setStep("Menghapus logo...");
        await homepageAdminApi.removePartnerLogo(id);
      }

      onSaved(item ? "Data mitra berhasil diperbarui." : "Mitra baru berhasil ditambahkan.");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
      setStep("");
    }
  }

  return (
    <ModalFrame onClose={onClose} title={item ? "Edit Mitra" : "Tambah Mitra"}>
      <form className="aa-form" onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {error && <p className="aa-error">{error}</p>}

        <TextField label="Nama mitra *" max={120} onChange={setName} value={name} />
        <TextField
          hint="Opsional, isi dengan https://... jika logo ingin bisa diklik."
          label="Website mitra (opsional)"
          max={300}
          onChange={setWebsiteUrl}
          value={websiteUrl}
        />

        <div className="aa-field" style={{ maxWidth: 160 }}>
          <span>
            <label htmlFor={`${uid}-sort`}>Urutan</label>
          </span>
          <input
            id={`${uid}-sort`}
            max={9999}
            min={0}
            onChange={(e) => setSortOrder(Number(e.target.value))}
            type="number"
            value={sortOrder}
          />
          <small style={{ color: "var(--admin-muted)", fontSize: 11.5 }}>
            Angka terkecil ditampilkan lebih dulu.
          </small>
        </div>

        <div className="aa-image-box">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="Pratinjau logo mitra" className="aa-image-preview" src={shown} style={{ objectFit: "contain", background: "#fff" }} />
          ) : (
            <div className="aa-image-empty">Belum ada logo</div>
          )}
          <div className="aa-image-actions">
            <input
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setRemoveLogo(false);
              }}
              type="file"
            />
            <small>
              JPG, PNG, atau WebP — maks. 5 MB (disimpan di Google Drive)
              {file ? ` · dipilih: ${file.name} (${formatFileSize(file.size)})` : ""}
            </small>
            {item?.logoUrl && !file && (
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                <input
                  checked={removeLogo}
                  onChange={(e) => setRemoveLogo(e.target.checked)}
                  type="checkbox"
                />
                Hapus logo saat ini
              </label>
            )}
          </div>
        </div>

        <StatusRadios onChange={setStatus} value={status} />

        <div className="aa-modal-actions" style={{ marginTop: 8 }}>
          <button className="aa-btn" disabled={saving} onClick={onClose} type="button">
            Batal
          </button>
          <button className="aa-btn aa-btn-primary" disabled={saving} type="submit">
            {saving ? step || "Menyimpan..." : item ? "Simpan Perubahan" : "Simpan"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function PartnersTab({ onNotice }: { onNotice: (msg: string) => void }) {
  const [items, setItems] = useState<AdminHomepagePartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState<"" | PublishStatus>("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminHomepagePartner | null>(null);
  const [deleting, setDeleting] = useState<AdminHomepagePartner | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    homepageAdminApi
      .listPartners()
      .then((res) => active && setItems(res))
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);

  const visible = useMemo(() => (filter ? items.filter((i) => i.status === filter) : items), [items, filter]);

  function saved(msg: string) {
    onNotice(msg);
    setReload((k) => k + 1);
  }

  async function toggle(item: AdminHomepagePartner) {
    const next: PublishStatus = item.status === "published" ? "draft" : "published";
    try {
      await homepageAdminApi.updatePartner(item.id, { status: next });
      saved(next === "published" ? "Mitra dipublikasikan." : "Mitra diubah ke Draf.");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDelBusy(true);
    setDelError(null);
    try {
      await homepageAdminApi.deletePartner(deleting.id);
      setDeleting(null);
      saved("Mitra berhasil dihapus.");
    } catch (err) {
      setDelError(errorMessage(err));
    } finally {
      setDelBusy(false);
    }
  }

  return (
    <>
      <section style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <select
          aria-label="Filter status mitra"
          onChange={(e) => setFilter(e.target.value as "" | PublishStatus)}
          style={{ ...INPUT_STYLE, width: 220 }}
          value={filter}
        >
          <option value="">Semua status</option>
          <option value="published">Dipublikasikan</option>
          <option value="draft">Draf</option>
        </select>
        <button className="aa-btn aa-btn-primary" onClick={() => setCreating(true)} type="button">
          + Tambah Mitra
        </button>
      </section>

      {error && <p className="aa-error">{error}</p>}

      <Register title="Daftar mitra">
        <section className="aa-table-wrap">
          <table className="aa-table">
            <thead>
              <tr>
                <th style={{ width: 120 }}>Logo</th>
                <th>Nama Mitra</th>
                <th style={{ width: 70, textAlign: "center" }}>Urutan</th>
                <th style={{ width: 130 }}>Status</th>
                <th style={{ width: 150, textAlign: "right" }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: "40px 16px", color: "var(--admin-muted)" }}>
                    Memuat data mitra...
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="aa-empty">
                      <p style={{ margin: 0, fontWeight: 600 }}>Belum ada mitra berlogo.</p>
                      <p style={{ margin: "4px 0 14px", fontSize: 13 }}>
                        Tanpa data mitra di sini, beranda menampilkan daftar teks mitra bawaan.
                      </p>
                      <button
                        className="aa-btn aa-btn-primary aa-btn-sm"
                        onClick={() => setCreating(true)}
                        type="button"
                      >
                        + Tambah Mitra
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                visible.map((item) => (
                  <tr data-record="" key={item.id}>
                    <td data-label="Logo">
                      {item.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt={item.name}
                          className="aa-thumb"
                          src={item.logoUrl}
                          style={{ objectFit: "contain", background: "#fff" }}
                        />
                      ) : (
                        <span style={{ fontSize: 11, color: "var(--admin-muted)" }}>Teks saja</span>
                      )}
                    </td>
                    <td data-label="Nama Mitra">
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{item.name}</div>
                      {item.websiteUrl && (
                        <a
                          href={item.websiteUrl}
                          rel="noreferrer"
                          style={{ color: "var(--admin-accent)", fontSize: 12, textDecoration: "underline" }}
                          target="_blank"
                        >
                          {item.websiteUrl}
                        </a>
                      )}
                    </td>
                    <td data-label="Urutan" style={{ textAlign: "center" }}>
                      {item.sortOrder}
                    </td>
                    <td data-label="Status">
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
                        <span
                          className={`aa-badge ${
                            item.status === "published" ? "aa-badge-published" : "aa-badge-draft"
                          }`}
                        >
                          {item.status === "published" ? "Dipublikasikan" : "Draf"}
                        </span>
                        <button
                          className="aa-btn aa-btn-sm"
                          onClick={() => toggle(item)}
                          style={{ fontSize: 11, padding: "2px 6px" }}
                          type="button"
                        >
                          {item.status === "published" ? "Jadikan Draf" : "Terbitkan"}
                        </button>
                      </div>
                    </td>
                    <td data-label="Aksi">
                      <div className="aa-actions">
                        <button className="aa-btn aa-btn-sm" onClick={() => setEditing(item)} type="button">
                          Edit
                        </button>
                        <button
                          className="aa-btn aa-btn-sm aa-btn-danger"
                          onClick={() => {
                            setDelError(null);
                            setDeleting(item);
                          }}
                          type="button"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </Register>

      {creating && <PartnerModal item={null} onClose={() => setCreating(false)} onSaved={saved} />}
      {editing && <PartnerModal item={editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete
          busy={delBusy}
          error={delError}
          message={
            <>
              Anda yakin ingin menghapus mitra <strong>&ldquo;{deleting.name}&rdquo;</strong>? File logo di Google
              Drive juga ikut dihapus.
            </>
          }
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
          title="Hapus Mitra?"
        />
      )}
    </>
  );
}
