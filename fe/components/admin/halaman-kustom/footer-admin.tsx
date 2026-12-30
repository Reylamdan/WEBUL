"use client";

import { useAdminData } from "@/components/admin/use-admin-data";
import { Contents } from "@/components/admin/workspace";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FooterView } from "@/components/site-footer-view";
import { cmsAdminApi, cmsErrorMessage, CmsApiError, type CmsFooterState } from "@/lib/cms-admin-api";
import {
  CONTACT_TYPES,
  DEFAULT_FOOTER_CONFIG,
  FOOTER_LIMITS,
  SOCIAL_PLATFORMS,
  normalizeFooter,
  type FooterColumn,
  type FooterConfig,
  type FooterContactLine,
  type FooterLink,
  type FooterSocial,
} from "@/lib/cms-footer-types";


// Halaman admin "Footer": mengatur teks, media sosial, kolom tautan, kontak, dan baris bawah footer website.
// Hanya admin utama (backend menolak role lain). Semua isi divalidasi lagi di backend.

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const setAt = <T,>(list: T[], index: number, value: T) => list.map((item, i) => (i === index ? value : item));
const removeAt = <T,>(list: T[], index: number) => list.filter((_, i) => i !== index);
const moveAt = <T,>(list: T[], index: number, dir: -1 | 1): T[] => {
  const target = index + dir;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

// Membuang baris kosong supaya admin tidak perlu menghapusnya satu per satu.
function cleanForSave(config: FooterConfig): FooterConfig {
  const trimLink = (link: FooterLink): FooterLink => ({ ...link, label: link.label.trim(), href: link.href.trim() });
  return {
    about: { text: config.about.text.trim() },
    social: config.social.map((item) => ({ ...item, url: item.url.trim() })).filter((item) => item.url),
    columns: config.columns
      .map((column) => ({ title: column.title.trim(), links: column.links.map(trimLink).filter((link) => link.label || link.href) }))
      .filter((column) => column.title || column.links.length > 0),
    contact: {
      title: config.contact.title.trim(),
      lines: config.contact.lines
        .map((line) => ({ ...line, label: line.label.trim(), value: line.value.trim() }))
        .filter((line) => line.label || line.value),
    },
    bottom: {
      copyright: config.bottom.copyright.trim(),
      links: config.bottom.links.map(trimLink).filter((link) => link.label || link.href),
    },
  };
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="aa-field">
      <span>{label}</span>
      {children}
      {hint && <small className="aa-hint">{hint}</small>}
    </label>
  );
}

function RowButtons({
  onUp,
  onDown,
  onRemove,
  upDisabled,
  downDisabled,
  name,
}: {
  onUp?: () => void;
  onDown?: () => void;
  onRemove: () => void;
  upDisabled?: boolean;
  downDisabled?: boolean;
  name: string;
}) {
  return (
    <div className="cms-menu-actions">
      {onUp && (
        <button aria-label={`Naikkan ${name}`} className="aa-btn aa-btn-sm" disabled={upDisabled} onClick={onUp} type="button">
          ▲
        </button>
      )}
      {onDown && (
        <button aria-label={`Turunkan ${name}`} className="aa-btn aa-btn-sm" disabled={downDisabled} onClick={onDown} type="button">
          ▼
        </button>
      )}
      <button aria-label={`Hapus ${name}`} className="aa-btn aa-btn-sm aa-btn-danger" onClick={onRemove} type="button">
        Hapus
      </button>
    </div>
  );
}

// Daftar tautan (dipakai di kolom footer dan di baris bawah).
function LinkList({
  links,
  max,
  onChange,
  label,
}: {
  links: FooterLink[];
  max: number;
  onChange: (next: FooterLink[]) => void;
  label: string;
}) {
  return (
    <div>
      {links.map((link, index) => (
        <div className="cms-footer-row" key={index}>
          <Field label="Teks tautan">
            <input
              maxLength={FOOTER_LIMITS.LINK_LABEL_MAX}
              onChange={(e) => onChange(setAt(links, index, { ...link, label: e.target.value }))}
              value={link.label}
            />
          </Field>
          <Field label="Alamat tujuan">
            <input
              onChange={(e) => onChange(setAt(links, index, { ...link, href: e.target.value }))}
              placeholder="/halaman-lain atau https://..."
              value={link.href}
            />
          </Field>
          <label className="cms-check">
            <input checked={link.newTab} onChange={(e) => onChange(setAt(links, index, { ...link, newTab: e.target.checked }))} type="checkbox" /> Buka di
            tab baru
          </label>
          <RowButtons
            downDisabled={index === links.length - 1}
            name={`${label} ${index + 1}`}
            onDown={() => onChange(moveAt(links, index, 1))}
            onRemove={() => onChange(removeAt(links, index))}
            onUp={() => onChange(moveAt(links, index, -1))}
            upDisabled={index === 0}
          />
        </div>
      ))}
      <button
        className="aa-btn aa-btn-sm"
        disabled={links.length >= max}
        onClick={() => onChange([...links, { label: "", href: "", newTab: false }])}
        type="button"
      >
        + Tambah tautan
      </button>
      {links.length >= max && <small className="aa-hint"> Maksimal {max} tautan.</small>}
    </div>
  );
}

function FooterEditor({ initial, onReload }: { initial: CmsFooterState; onReload: () => void }) {
  const startConfig = useMemo(() => (initial.config ? normalizeFooter(initial.config) : clone(DEFAULT_FOOTER_CONFIG)), [initial.config]);
  const [draft, setDraft] = useState<FooterConfig>(() => clone(startConfig));
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(cleanForSave(startConfig)));
  const [updatedAt, setUpdatedAt] = useState<string | null>(initial.updatedAt);
  const [stored, setStored] = useState(initial.config !== null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[]; conflict: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dirty = JSON.stringify(cleanForSave(draft)) !== savedJson;

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const patch = (next: Partial<FooterConfig>) => {
    setNotice(null);
    setDraft((current) => ({ ...current, ...next }));
  };

  function applyState(state: CmsFooterState) {
    const config = state.config ? normalizeFooter(state.config) : clone(DEFAULT_FOOTER_CONFIG);
    setDraft(clone(config));
    setSavedJson(JSON.stringify(cleanForSave(config)));
    setUpdatedAt(state.updatedAt);
    setStored(state.config !== null);
  }

  async function save() {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const state = await cmsAdminApi.saveFooter(cleanForSave(draft), updatedAt);
      applyState(state);
      setNotice("Perubahan bagian bawah website sudah tayang.");
    } catch (err) {
      setError({
        message: cmsErrorMessage(err),
        details: err instanceof CmsApiError ? err.details.map((detail) => detail.message) : [],
        conflict: err instanceof CmsApiError && err.status === 409,
      });
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    if (!window.confirm("Kembalikan Bagian bawah website ke tampilan bawaan? Semua pengaturan Bagian bawah website yang sudah Anda simpan akan dihapus.")) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      applyState(await cmsAdminApi.resetFooter());
      setNotice("Bagian bawah website dikembalikan ke tampilan bawaan.");
    } catch (err) {
      setError({ message: cmsErrorMessage(err), details: [], conflict: false });
    } finally {
      setSaving(false);
    }
  }

  const usedPlatforms = new Set(draft.social.map((item) => item.platform));
  const freePlatforms = SOCIAL_PLATFORMS.filter((platform) => !usedPlatforms.has(platform.id));

  const setSocial = (social: FooterSocial[]) => patch({ social });
  const setColumns = (columns: FooterColumn[]) => patch({ columns });
  const setLines = (lines: FooterContactLine[]) => patch({ contact: { ...draft.contact, lines } });

  return (
    <section className="aa-page" data-module="footer">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Bagian bawah website</h1>
          <p className="aa-subtitle">
            Atur bagian bawah website: deskripsi, media sosial, kolom tautan, kontak, dan hak cipta. Perubahan tampil di semua halaman setelah
            disimpan.
          </p>
        </div>
        <div className="cms-header-actions">
          <Link className="aa-btn" href="/admin/halaman-kustom">
            Halaman Kustom
          </Link>
          {stored && (
            <button className="aa-btn" disabled={saving} onClick={() => void reset()} type="button">
              Kembalikan ke bawaan
            </button>
          )}
          <button className="aa-btn aa-btn-primary" disabled={saving || !dirty} onClick={() => void save()} type="button">
            {saving ? "Menyimpan..." : "Simpan Bagian bawah website"}
          </button>
        </div>
      </header>
      <Contents title="Bagian bawah website" />

      {!stored && (
        <p className="aa-notice" role="status">
          Bagian bawah website belum pernah diubah, jadi yang tampil di website adalah isi bawaan. Anda bisa langsung mengeditnya di bawah ini.
        </p>
      )}
      {dirty && (
        <p aria-live="polite" className="aa-notice" role="status">
          Ada perubahan yang belum disimpan.
        </p>
      )}
      {notice && (
        <p aria-live="polite" className="aa-notice" onClick={() => setNotice(null)} role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="aa-error" role="alert">
          <p>{error.message}</p>
          {error.details.length > 0 && (
            <ul>
              {error.details.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          )}
          {error.conflict && (
            <button className="aa-btn aa-btn-sm" onClick={onReload} type="button">
              Muat ulang Bagian bawah website terbaru
            </button>
          )}
        </div>
      )}

      <div className="aa-card-box">
        <h2 className="aa-section-title">Tentang universitas</h2>
        <Field hint={`${draft.about.text.length}/${FOOTER_LIMITS.ABOUT_MAX} karakter`} label="Deskripsi singkat (di bawah logo)">
          <textarea
            maxLength={FOOTER_LIMITS.ABOUT_MAX}
            onChange={(e) => patch({ about: { text: e.target.value } })}
            rows={3}
            value={draft.about.text}
          />
        </Field>
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Media sosial</h2>
        <p className="aa-hint">Ikon hanya tampil bila tautannya diisi. Tautan harus menuju akun resmi di platform yang dipilih.</p>
        {draft.social.map((item, index) => {
          const platform = SOCIAL_PLATFORMS.find((entry) => entry.id === item.platform);
          const options = SOCIAL_PLATFORMS.filter((entry) => entry.id === item.platform || !usedPlatforms.has(entry.id));
          return (
            <div className="cms-footer-row" key={`${item.platform}:${index}`}>
              <Field label="Platform">
                <select onChange={(e) => setSocial(setAt(draft.social, index, { ...item, platform: e.target.value as FooterSocial["platform"] }))} value={item.platform}>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tautan akun">
                <input
                  onChange={(e) => setSocial(setAt(draft.social, index, { ...item, url: e.target.value }))}
                  placeholder={platform?.example}
                  value={item.url}
                />
              </Field>
              <RowButtons name={platform?.label ?? "media sosial"} onRemove={() => setSocial(removeAt(draft.social, index))} />
            </div>
          );
        })}
        <button
          className="aa-btn aa-btn-sm"
          disabled={freePlatforms.length === 0}
          onClick={() => setSocial([...draft.social, { platform: freePlatforms[0].id, url: "" }])}
          type="button"
        >
          + Tambah media sosial
        </button>
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Kolom tautan</h2>
        <p className="aa-hint">Sampai {FOOTER_LIMITS.COLUMNS_MAX} kolom, masing-masing berisi tautan ke halaman website atau situs lain.</p>
        {draft.columns.map((column, index) => (
          <fieldset className="cms-fieldset cms-footer-column" key={index}>
            <legend>Kolom {index + 1}</legend>
            <div className="cms-footer-row">
              <Field label="Judul kolom">
                <input
                  maxLength={FOOTER_LIMITS.TITLE_MAX}
                  onChange={(e) => setColumns(setAt(draft.columns, index, { ...column, title: e.target.value }))}
                  value={column.title}
                />
              </Field>
              <RowButtons
                downDisabled={index === draft.columns.length - 1}
                name={`kolom ${index + 1}`}
                onDown={() => setColumns(moveAt(draft.columns, index, 1))}
                onRemove={() => {
                  if (window.confirm(`Hapus kolom "${column.title || index + 1}" beserta ${column.links.length} tautan di dalamnya?`)) {
                    setColumns(removeAt(draft.columns, index));
                  }
                }}
                onUp={() => setColumns(moveAt(draft.columns, index, -1))}
                upDisabled={index === 0}
              />
            </div>
            <LinkList
              label="tautan"
              links={column.links}
              max={FOOTER_LIMITS.COLUMN_LINKS_MAX}
              onChange={(links) => setColumns(setAt(draft.columns, index, { ...column, links }))}
            />
          </fieldset>
        ))}
        <button
          className="aa-btn aa-btn-sm"
          disabled={draft.columns.length >= FOOTER_LIMITS.COLUMNS_MAX}
          onClick={() => setColumns([...draft.columns, { title: "", links: [] }])}
          type="button"
        >
          + Tambah kolom
        </button>
        {draft.columns.length >= FOOTER_LIMITS.COLUMNS_MAX && <small className="aa-hint"> Maksimal {FOOTER_LIMITS.COLUMNS_MAX} kolom.</small>}
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Kontak</h2>
        <Field label="Judul bagian kontak">
          <input maxLength={FOOTER_LIMITS.TITLE_MAX} onChange={(e) => patch({ contact: { ...draft.contact, title: e.target.value } })} value={draft.contact.title} />
        </Field>
        {draft.contact.lines.map((line, index) => (
          <div className="cms-footer-row" key={index}>
            <Field label="Jenis">
              <select onChange={(e) => setLines(setAt(draft.contact.lines, index, { ...line, type: e.target.value as FooterContactLine["type"] }))} value={line.type}>
                {CONTACT_TYPES.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Nama (mis. Alamat)">
              <input
                maxLength={FOOTER_LIMITS.CONTACT_LABEL_MAX}
                onChange={(e) => setLines(setAt(draft.contact.lines, index, { ...line, label: e.target.value }))}
                value={line.label}
              />
            </Field>
            <Field label="Isi">
              <input
                maxLength={FOOTER_LIMITS.CONTACT_VALUE_MAX}
                onChange={(e) => setLines(setAt(draft.contact.lines, index, { ...line, value: e.target.value }))}
                placeholder={line.type === "email" ? "nama@domain.ac.id" : line.type === "text" ? "" : "0812-3456-7890"}
                value={line.value}
              />
            </Field>
            <RowButtons
              downDisabled={index === draft.contact.lines.length - 1}
              name={`kontak ${index + 1}`}
              onDown={() => setLines(moveAt(draft.contact.lines, index, 1))}
              onRemove={() => setLines(removeAt(draft.contact.lines, index))}
              onUp={() => setLines(moveAt(draft.contact.lines, index, -1))}
              upDisabled={index === 0}
            />
          </div>
        ))}
        <button
          className="aa-btn aa-btn-sm"
          disabled={draft.contact.lines.length >= FOOTER_LIMITS.CONTACT_LINES_MAX}
          onClick={() => setLines([...draft.contact.lines, { type: "text", label: "", value: "" }])}
          type="button"
        >
          + Tambah kontak
        </button>
        <p className="aa-hint">Email, telepon, dan WhatsApp otomatis menjadi tautan yang bisa diklik pengunjung.</p>
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Baris paling bawah</h2>
        <Field hint={`${draft.bottom.copyright.length}/${FOOTER_LIMITS.COPYRIGHT_MAX} karakter`} label="Teks hak cipta">
          <input
            maxLength={FOOTER_LIMITS.COPYRIGHT_MAX}
            onChange={(e) => patch({ bottom: { ...draft.bottom, copyright: e.target.value } })}
            value={draft.bottom.copyright}
          />
        </Field>
        <LinkList
          label="tautan bawah"
          links={draft.bottom.links}
          max={FOOTER_LIMITS.BOTTOM_LINKS_MAX}
          onChange={(links) => patch({ bottom: { ...draft.bottom, links } })}
        />
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Pratinjau</h2>
        <p className="aa-hint">Tampilan Bagian bawah website dengan isi yang sedang Anda edit (belum tentu sudah disimpan).</p>
        <div className="cms-footer-preview">
          <FooterView config={cleanForSave(draft)} />
        </div>
      </div>
    </section>
  );
}

export function FooterAdmin() {
  const [refresh, setRefresh] = useState(0);
  const state = useAdminData(`cms-footer-admin:${refresh}`, () => cmsAdminApi.getFooter());

  if (state.error && !state.data) {
    return (
      <section className="aa-page">
        <p className="aa-error" role="alert">
          {cmsErrorMessage(state.error)}
        </p>
      </section>
    );
  }
  if (!state.data) {
    return (
      <section className="aa-page">
        <p aria-live="polite" className="aa-empty">
          Memuat Bagian bawah website...
        </p>
      </section>
    );
  }
  return <FooterEditor initial={state.data} key={`${refresh}:${state.data.updatedAt ?? "bawaan"}`} onReload={() => setRefresh((n) => n + 1)} />;
}
