// Cermin kebijakan password backend (be/src/utils/passwordPolicy.js) untuk umpan balik langsung di form.
// Backend tetap penentu: nilai ini hanya kenyamanan tampilan.
export const MIN_PASSWORD_LENGTH = 12;

export type PasswordRule = { id: string; label: string; ok: boolean };

export function evaluatePassword(password: string, email = ""): PasswordRule[] {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const rules: PasswordRule[] = [
    { id: "len", label: `Minimal ${MIN_PASSWORD_LENGTH} karakter`, ok: [...password].length >= MIN_PASSWORD_LENGTH },
    { id: "lower", label: "Memuat huruf kecil", ok: /[a-z]/.test(password) },
    { id: "upper", label: "Memuat huruf besar", ok: /[A-Z]/.test(password) },
    { id: "digit", label: "Memuat angka", ok: /\d/.test(password) },
    { id: "symbol", label: "Memuat simbol", ok: /[^A-Za-z0-9\s]/.test(password) },
    {
      id: "bytes",
      label: "Maksimal 72 byte",
      ok: new TextEncoder().encode(password).length <= 72,
    },
  ];
  if (local.length >= 4) {
    rules.push({
      id: "email",
      label: "Tidak memuat bagian dari email",
      ok: !password.toLowerCase().includes(local),
    });
  }
  return rules;
}

export const isStrongPassword = (password: string, email = ""): boolean =>
  evaluatePassword(password, email).every((rule) => rule.ok);
