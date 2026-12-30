"use client";

import { useId, useState } from "react";
import { evaluatePassword } from "@/lib/password-policy";

/** Input password dengan tombol tampil/sembunyi. Tidak pernah menampilkan password lama milik siapa pun. */
export function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  disabled?: boolean;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="aa-field">
      <label htmlFor={id} style={{ fontSize: 14, fontWeight: 600 }}>
        {label} <span className="aa-required">*</span>
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          autoComplete={autoComplete}
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          required
          spellCheck={false}
          style={{ flex: 1, minWidth: 0 }}
          type={show ? "text" : "password"}
          value={value}
        />
        <button
          aria-pressed={show}
          className="aa-btn aa-btn-secondary aa-btn-sm"
          onClick={() => setShow((current) => !current)}
          type="button"
        >
          {show ? "Sembunyikan" : "Tampilkan"}
        </button>
      </div>
    </div>
  );
}

export function PasswordChecklist({ password, email }: { password: string; email?: string }) {
  if (!password) return null;
  return (
    <ul aria-label="Syarat password" className="aa-page-info" style={{ margin: 0, paddingLeft: 18 }}>
      {evaluatePassword(password, email).map((rule) => (
        <li key={rule.id} style={{ color: rule.ok ? "var(--admin-success)" : "var(--admin-danger)" }}>
          {rule.ok ? "✓" : "✗"} {rule.label}
        </li>
      ))}
    </ul>
  );
}