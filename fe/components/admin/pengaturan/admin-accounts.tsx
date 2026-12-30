"use client";

import { LoadError } from "@/components/admin/load-error";
import { EmptyState } from "@/components/admin/empty-state";
import { Register } from "@/components/admin/workspace";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import {
  createTemporaryAdminPassword,
  deleteAdminAccount,
  listAdminAccounts,
  setAdminPassword,
  updateAdminAccount,
  type AdminAccount,
} from "@/lib/admin-auth";
import { isStrongPassword } from "@/lib/password-policy";
import { AccountFormModal, ConfirmModal, pageLabels } from "./account-modals";
import { PasswordChecklist, PasswordInput } from "./password-fields";

const formatDate = (value: string | null) =>
  value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";

const messageOf = (error: unknown) => {
  if (error instanceof ApiError && error.status === 403) return "Anda tidak memiliki hak untuk tindakan ini.";
  if (error instanceof ApiError && error.status === 429) return "Terlalu banyak permintaan. Coba lagi beberapa saat lagi.";
  return error instanceof Error ? error.message : "Terjadi kesalahan.";
};

function TemporaryPasswordReveal({ account, password, onDone }: { account: AdminAccount; password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div aria-modal="true" className="aa-modal-backdrop" role="dialog">
      <div className="aa-modal" style={{ maxWidth: 520 }}>
        <header className="aa-modal-header">
          <h2 className="aa-modal-title">Password Sementara</h2>
        </header>
        <p className="aa-error" role="alert">
          Password ini hanya ditampilkan SEKALI dan tidak dapat dilihat lagi setelah jendela ini ditutup. Salin
          sekarang, lalu berikan kepada <strong>{account.name}</strong> lewat saluran yang aman.
        </p>
        <p className="aa-page-info">Akun: {account.email}</p>
        <code
          aria-label="Password sementara"
          style={{ display: "block", padding: "14px 16px", fontSize: 20, letterSpacing: 1, userSelect: "all", wordBreak: "break-all", border: "1px dashed var(--admin-line)", borderRadius: 8 }}
        >
          {password}
        </code>
        <div className="aa-modal-footer">
          <button
            className="aa-btn aa-btn-secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
            type="button"
          >
            {copied ? "Tersalin ✓" : "Salin"}
          </button>
          <button className="aa-btn aa-btn-primary" onClick={onDone} type="button">
            Saya sudah menyalinnya
          </button>
        </div>
      </div>
    </div>
  );
}

function ManagePasswordModal({
  account,
  onClose,
  onTemporary,
  onDone,
}: {
  account: AdminAccount;
  onClose: () => void;
  onTemporary: (password: string) => void;
  onDone: (message: string) => void;
}) {
  const [mode, setMode] = useState<"manual" | "temporary">("temporary");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");

    if (mode === "manual") {
      if (!isStrongPassword(next, account.email)) return setError("Password baru belum memenuhi semua syarat.");
      if (next !== confirm) return setError("Konfirmasi password tidak sama.");
    }

    setBusy(true);
    try {
      if (mode === "manual") {
        await setAdminPassword(account.id, next, confirm);
        setNext("");
        setConfirm("");
        onDone(`Password ${account.name} berhasil diubah dan seluruh sesinya dicabut.`);
      } else {
        onTemporary(await createTemporaryAdminPassword(account.id));
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div aria-modal="true" className="aa-modal-backdrop" role="dialog">
      <div className="aa-modal" style={{ maxWidth: 540 }}>
        <header className="aa-modal-header">
          <h2 className="aa-modal-title">Ubah Password — {account.name}</h2>
          <button aria-label="Tutup" className="aa-modal-close" disabled={busy} onClick={onClose} type="button">
            ×
          </button>
        </header>
        <form className="aa-form" onSubmit={submit}>
          {error ? (
            <p className="aa-error" role="alert">
              {error}
            </p>
          ) : null}
          <p className="aa-page-info">
            {account.email} · {account.roleLabel}. Password lama tidak dapat dilihat. Setelah diubah, seluruh sesi
            akun ini dicabut dan password lamanya tidak berlaku lagi.
          </p>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input checked={mode === "temporary"} name="mode" onChange={() => setMode("temporary")} type="radio" />
              Buat password sementara otomatis
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input checked={mode === "manual"} name="mode" onChange={() => setMode("manual")} type="radio" />
              Tetapkan password baru
            </label>
          </div>

          {mode === "manual" ? (
            <>
              <PasswordInput autoComplete="new-password" disabled={busy} label="Password baru" onChange={setNext} value={next} />
              <PasswordChecklist email={account.email} password={next} />
              <PasswordInput autoComplete="new-password" disabled={busy} label="Konfirmasi password baru" onChange={setConfirm} value={confirm} />
            </>
          ) : (
            <p className="aa-page-info">
              Sistem membuat password acak 16 karakter dengan generator kriptografis. Password ditampilkan satu kali
              kepada Anda setelah berhasil.
            </p>
          )}

          <div className="aa-modal-footer">
            <button className="aa-btn aa-btn-secondary" disabled={busy} onClick={onClose} type="button">
              Batal
            </button>
            <button className="aa-btn aa-btn-primary" disabled={busy} type="submit">
              {busy ? "Memproses..." : mode === "temporary" ? "Buat Password Sementara" : "Simpan Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminAccountsAdmin() {
  const [query, setQuery] = useState("");
  const [accounts, setAccounts] = useState<AdminAccount[] | null>(null);
  const visibleAccounts = accounts?.filter(account => [account.name, account.email, account.roleLabel].some(value => value.toLowerCase().includes(query.trim().toLowerCase())));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [target, setTarget] = useState<AdminAccount | null>(null);
  const [reveal, setReveal] = useState<{ account: AdminAccount; password: string } | null>(null);
  // null = tertutup, { account: null } = tambah admin baru.
  const [form, setForm] = useState<{ account: AdminAccount | null } | null>(null);
  const [confirmation, setConfirmation] = useState<{ type: "status" | "delete"; account: AdminAccount } | null>(null);

  const finish = (message: string) => {
    setForm(null);
    setConfirmation(null);
    setNotice(message);
    void load();
  };

  const load = useCallback(async () => {
    try {
      setAccounts(await listAdminAccounts());
      setError("");
    } catch (err) {
      setError(messageOf(err));
      setAccounts([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listAdminAccounts()
      .then((list) => active && setAccounts(list))
      .catch((err: unknown) => {
        if (!active) return;
        setError(messageOf(err));
        setAccounts([]);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="aa-page" data-module="admin-accounts">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Akun & Password Admin</h1>
          <p className="aa-subtitle">
            Khusus Admin Utama. Tambah admin baru dan pilih halamannya, edit email, nonaktifkan atau hapus akun, serta
            atur password. Password lama tidak dapat dilihat.
          </p>
        </div>
        <button className="aa-btn aa-btn-primary" onClick={() => setForm({ account: null })} type="button">
          + Tambah Admin
        </button>
      </header>

      {notice ? (
        <p className="aa-notice" onClick={() => setNotice("")} role="status">
          {notice}
        </p>
      ) : null}
      {error ? <LoadError retry={load} /> : accounts === null ? (
        <p className="aa-page-info">Memuat daftar akun...</p>
      ) : (
        <Register title="Akun dan hak akses">
          <label className="aa-field ul-directory">Cari akun
            <input type="search" value={query} placeholder="Nama, email, atau peran" onChange={event => setQuery(event.target.value)} />
          </label>
          <div className="aa-table-wrap">
          <table className="aa-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Email</th>
                <th>Role</th>
                <th>Akses halaman</th>
                <th>Status</th>
                <th>Login terakhir</th>
                <th>Password diubah</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {visibleAccounts?.length === 0 && <tr><td colSpan={8}><EmptyState filtered={Boolean(query.trim())} onAdd={() => setForm({ account: null })} label="Tambah akun" /></td></tr>}
              {visibleAccounts?.map((account) => (
                <tr data-record="" key={account.id}>
                  <td data-label="Nama">
                    {account.name}
                    {account.isSelf ? " (Anda)" : ""}
                  </td>
                  <td data-label="Email">{account.email}</td>
                  <td data-label="Role">{account.roleLabel}</td>
                  <td data-label="Akses halaman" style={{ maxWidth: 260 }}>
                    {account.role === "admin_utama" ? "Semua halaman" : pageLabels(account.pages).join(", ") || "Belum ada"}
                  </td>
                  <td data-label="Status">
                    <span className={`aa-badge ${account.isActive ? "aa-badge-published" : "aa-badge-draft"}`}>
                      {account.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>
                  <td data-label="Login terakhir">{formatDate(account.lastLoginAt)}</td>
                  <td data-label="Password diubah">{formatDate(account.passwordChangedAt)}</td>
                  <td data-label="Aksi">
                    {account.isSelf ? (
                      <a className="aa-btn aa-btn-secondary aa-btn-sm" href="/admin/pengaturan/password-saya">
                        Ubah password saya
                      </a>
                    ) : account.canManage ? (
                      <div className="aa-actions">
                        <button className="aa-btn aa-btn-primary aa-btn-sm" onClick={() => setForm({ account })} type="button">
                          Edit
                        </button>
                        <button className="aa-btn aa-btn-secondary aa-btn-sm" onClick={() => setTarget(account)} type="button">
                          Password
                        </button>
                        <button className="aa-btn aa-btn-secondary aa-btn-sm" onClick={() => setConfirmation({ type: "status", account })} type="button">
                          {account.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button className="aa-btn aa-btn-danger aa-btn-sm" onClick={() => setConfirmation({ type: "delete", account })} type="button">
                          Hapus
                        </button>
                      </div>
                    ) : (
                      <span className="aa-page-info" title="Akun dengan hak sederajat tidak dapat diubah oleh admin lain">
                        Tidak diizinkan
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </Register>
      )}

      {target ? (
        <ManagePasswordModal
          account={target}
          onClose={() => setTarget(null)}
          onDone={(message) => {
            setTarget(null);
            setNotice(message);
            void load();
          }}
          onTemporary={(password) => {
            setReveal({ account: target, password });
            setTarget(null);
            void load();
          }}
        />
      ) : null}

      {form ? (
        <AccountFormModal
          account={form.account}
          messageOf={messageOf}
          onClose={() => setForm(null)}
          onCreated={(account, temporaryPassword) => {
            if (temporaryPassword) setReveal({ account, password: temporaryPassword });
            finish(`Admin ${account.name} berhasil ditambahkan.`);
          }}
          onUpdated={finish}
        />
      ) : null}

      {confirmation?.type === "status" ? (
        <ConfirmModal
          confirmLabel={confirmation.account.isActive ? "Nonaktifkan" : "Aktifkan"}
          danger={confirmation.account.isActive}
          description={
            confirmation.account.isActive
              ? `${confirmation.account.name} langsung keluar dari semua perangkat dan tidak bisa login sampai diaktifkan lagi.`
              : `${confirmation.account.name} dapat login kembali.`
          }
          messageOf={messageOf}
          onClose={() => setConfirmation(null)}
          onConfirm={async () => {
            const { account } = confirmation;
            await updateAdminAccount(account.id, { isActive: !account.isActive });
            finish(`Akun ${account.name} ${account.isActive ? "dinonaktifkan" : "diaktifkan"}.`);
          }}
          title={`${confirmation.account.isActive ? "Nonaktifkan" : "Aktifkan"} akun`}
        />
      ) : null}

      {confirmation?.type === "delete" ? (
        <ConfirmModal
          confirmLabel="Hapus Permanen"
          danger
          description={`Akun ${confirmation.account.name} (${confirmation.account.email}) akan dihapus permanen dan tidak bisa dikembalikan.`}
          messageOf={messageOf}
          onClose={() => setConfirmation(null)}
          onConfirm={async () => {
            await deleteAdminAccount(confirmation.account.id);
            finish(`Akun ${confirmation.account.name} dihapus.`);
          }}
          title="Hapus akun admin"
        />
      ) : null}

      {reveal ? (
        <TemporaryPasswordReveal
          account={reveal.account}
          onDone={() => {
            setReveal(null); // password dibuang dari memori
            setNotice("Password sementara telah dibuat. Pastikan sudah diserahkan kepada pemilik akun.");
          }}
          password={reveal.password}
        />
      ) : null}
    </section>
  );
}
