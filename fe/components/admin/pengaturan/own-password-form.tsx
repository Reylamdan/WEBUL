"use client";

import { useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { changeOwnAdminPassword } from "@/lib/admin-auth";
import { isStrongPassword } from "@/lib/password-policy";
import { PasswordChecklist, PasswordInput } from "./password-fields";

export function OwnPasswordForm({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");

    if (!isStrongPassword(next, email)) return setError("Password baru belum memenuhi semua syarat.");
    if (next !== confirm) return setError("Konfirmasi password baru tidak sama.");
    if (next === current) return setError("Password baru harus berbeda dari password lama.");

    setBusy(true);
    try {
      await changeOwnAdminPassword(current, next, confirm);
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
      // Backend sudah mencabut semua sesi (termasuk sesi ini): login ulang dengan password baru.
      window.setTimeout(() => window.location.href = "/admin/login?reason=password-changed", 2500);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "INVALID_CURRENT_PASSWORD"
          ? "Password lama salah."
          : err instanceof ApiError && err.status === 429
            ? "Terlalu banyak percobaan. Coba lagi dalam 15 menit."
            : err instanceof Error
              ? err.message
              : "Password belum dapat diubah.",
      );
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="aa-notice" role="status">
        Password berhasil diubah. Seluruh sesi Anda telah dicabut; Anda akan diarahkan ke halaman login untuk masuk
        dengan password baru...
      </p>
    );
  }

  return (
    <form className="aa-card-box" onSubmit={submit} style={{ maxWidth: 520 }}>
      {error ? (
        <p className="aa-error" role="alert">
          {error}
        </p>
      ) : null}
      <PasswordInput autoComplete="current-password" disabled={busy} label="Password lama" onChange={setCurrent} value={current} />
      <PasswordInput autoComplete="new-password" disabled={busy} label="Password baru" onChange={setNext} value={next} />
      <PasswordChecklist email={email} password={next} />
      <PasswordInput autoComplete="new-password" disabled={busy} label="Konfirmasi password baru" onChange={setConfirm} value={confirm} />
      <p className="aa-page-info">
        Setelah berhasil, semua sesi login Anda dicabut dan Anda harus masuk kembali dengan password baru.
      </p>
      <div className="aa-modal-footer">
        <button className="aa-btn aa-btn-primary" disabled={busy} type="submit">
          {busy ? "Menyimpan..." : "Ubah Password"}
        </button>
      </div>
    </form>
  );
}
