"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ADMIN_NAV_GROUPS } from "@/components/admin/admin-nav-data";
import { createAdminAccount, updateAdminAccount, type AdminAccount } from "@/lib/admin-auth";
import { isStrongPassword } from "@/lib/password-policy";
import { PasswordChecklist, PasswordInput } from "./password-fields";

// Halaman akun/password khusus admin utama dan tidak bisa diberikan (backend juga menolaknya).
const NOT_ASSIGNABLE = new Set(["akun-admin", "password-saya"]);

const PAGE_GROUPS = ADMIN_NAV_GROUPS.map((group) => ({
  title: group.groupTitle,
  items: group.items.filter((item) => !NOT_ASSIGNABLE.has(item.id)),
})).filter((group) => group.items.length > 0);

export const pageLabels = (pages: string[]) =>
  PAGE_GROUPS.flatMap((group) => group.items)
    .filter((item) => pages.includes(item.id))
    .map((item) => item.label);

function PagePicker({ value, onChange, disabled }: { value: string[]; onChange: (pages: string[]) => void; disabled: boolean }) {
  const toggle = (ids: string[], checked: boolean) =>
    onChange(checked ? [...new Set([...value, ...ids])] : value.filter((id) => !ids.includes(id)));
  const row = { display: "flex", gap: 8, alignItems: "center" } as const;

  return (
    <fieldset disabled={disabled} style={{ border: 0, padding: 0, margin: 0 }}>
      <legend style={{ fontWeight: 600, marginBottom: 4 }}>
        Halaman yang boleh dibuka <span className="aa-required">*</span>
      </legend>
      <p className="aa-page-info">Centang satu halaman saja atau campur dari beberapa bagian. Dipilih: {value.length}</p>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", marginTop: 8 }}>
        {PAGE_GROUPS.map((group) => {
          const ids = group.items.map((item) => item.id);
          const chosen = ids.filter((id) => value.includes(id)).length;
          return (
            <div key={group.title} style={{ border: "1px solid var(--admin-line)", borderRadius: 8, padding: 12, display: "grid", gap: 6, alignContent: "start" }}>
              <label style={{ ...row, fontWeight: 600 }}>
                <input
                  aria-label={`Pilih semua ${group.title}`}
                  checked={chosen === ids.length}
                  onChange={(event) => toggle(ids, event.target.checked)}
                  ref={(node) => {
                    if (node) node.indeterminate = chosen > 0 && chosen < ids.length;
                  }}
                  type="checkbox"
                />
                {group.title}
              </label>
              {group.items.map((item) => (
                <label key={item.id} style={{ ...row, paddingLeft: 22 }}>
                  <input checked={value.includes(item.id)} onChange={(event) => toggle([item.id], event.target.checked)} type="checkbox" />
                  {item.label}
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function Modal({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div aria-label={title} aria-modal="true" className="aa-modal-backdrop" role="dialog">
      <div className="aa-modal" style={{ maxWidth: 720 }}>
        <header className="aa-modal-header">
          <h2 className="aa-modal-title">{title}</h2>
          <button aria-label="Tutup" className="aa-modal-close" disabled={busy} onClick={onClose} type="button">
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** Tambah admin (account = null) atau edit nama, email, dan halaman akun yang ada. */
export function AccountFormModal({
  account,
  messageOf,
  onClose,
  onCreated,
  onUpdated,
}: {
  account: AdminAccount | null;
  messageOf: (error: unknown) => string;
  onClose: () => void;
  onCreated: (account: AdminAccount, temporaryPassword?: string) => void;
  onUpdated: (message: string) => void;
}) {
  const [name, setName] = useState(account?.name ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  const [pages, setPages] = useState<string[]>(account?.pages ?? []);
  const [mode, setMode] = useState<"temporary" | "manual">("temporary");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const emailChanged = account !== null && email.trim().toLowerCase() !== account.email;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (name.trim().length < 2) return setError("Nama minimal 2 karakter.");
    if (pages.length === 0) return setError("Pilih minimal satu halaman.");
    const manual = account === null && mode === "manual";
    if (manual && !isStrongPassword(password, email)) return setError("Password belum memenuhi semua syarat.");
    if (manual && password !== confirm) return setError("Konfirmasi password tidak sama.");

    setBusy(true);
    try {
      if (account) {
        const pagesChanged = pages.length !== account.pages.length || pages.some((page) => !account.pages.includes(page));
        await updateAdminAccount(account.id, { name, email, ...(pagesChanged ? { pages } : {}) });
        onUpdated(`Akun ${name.trim()} berhasil diperbarui.`);
      } else {
        const result = await createAdminAccount({
          name,
          email,
          pages,
          ...(manual ? { newPassword: password, confirmPassword: confirm } : {}),
        });
        onCreated(result.account, result.temporaryPassword);
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal busy={busy} onClose={onClose} title={account ? `Edit Admin — ${account.name}` : "Tambah Admin Baru"}>
      <form className="aa-form" noValidate onSubmit={submit}>
        {error ? (
          <p className="aa-error" role="alert">
            {error}
          </p>
        ) : null}
        <label className="aa-field">
          <span>Nama</span>
          <input disabled={busy} maxLength={100} onChange={(event) => setName(event.target.value)} type="text" value={name} />
        </label>
        <label className="aa-field">
          <span>Email (dipakai untuk login)</span>
          <input autoComplete="off" disabled={busy} maxLength={254} onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
        </label>
        {emailChanged ? (
          <p className="aa-page-info">Setelah disimpan, akun ini keluar dari semua perangkat dan harus login dengan email baru.</p>
        ) : null}

        <PagePicker disabled={busy} onChange={setPages} value={pages} />

        {account === null ? (
          <>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input checked={mode === "temporary"} name="mode" onChange={() => setMode("temporary")} type="radio" />
                Buat password sementara otomatis
              </label>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input checked={mode === "manual"} name="mode" onChange={() => setMode("manual")} type="radio" />
                Tentukan password sendiri
              </label>
            </div>
            {mode === "manual" ? (
              <>
                <PasswordInput autoComplete="new-password" disabled={busy} label="Password" onChange={setPassword} value={password} />
                <PasswordChecklist email={email} password={password} />
                <PasswordInput autoComplete="new-password" disabled={busy} label="Konfirmasi password" onChange={setConfirm} value={confirm} />
              </>
            ) : null}
          </>
        ) : null}

        <div className="aa-modal-footer">
          <button className="aa-btn aa-btn-secondary" disabled={busy} onClick={onClose} type="button">
            Batal
          </button>
          <button className="aa-btn aa-btn-primary" disabled={busy} type="submit">
            {busy ? "Memproses..." : account ? "Simpan Perubahan" : "Tambah Admin"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmModal({
  title,
  description,
  confirmLabel,
  danger,
  messageOf,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  messageOf: (error: unknown) => string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal busy={busy} onClose={onClose} title={title}>
      {error ? (
        <p className="aa-error" role="alert">
          {error}
        </p>
      ) : null}
      <p className="aa-page-info">{description}</p>
      <div className="aa-modal-footer">
        <button className="aa-btn aa-btn-secondary" disabled={busy} onClick={onClose} type="button">
          Batal
        </button>
        <button
          className={`aa-btn ${danger ? "aa-btn-danger" : "aa-btn-primary"}`}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onConfirm();
            } catch (err) {
              setError(messageOf(err));
              setBusy(false);
            }
          }}
          type="button"
        >
          {busy ? "Memproses..." : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
