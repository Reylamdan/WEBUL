const crypto = require("crypto");
const { MAX_PASSWORD_BYTES } = require("./password");

const MIN_LENGTH = 12;

const COMMON = new Set([
  "password", "passw0rd", "password1", "password123", "admin123", "administrator", "qwerty123",
  "12345678", "123456789", "1234567890", "universitaslia", "lia12345", "welcome123", "letmein123",
]);

// Mengembalikan daftar pesan pelanggaran (kosong = lolos). context: { email, name } untuk menolak
// password yang memuat bagian akunnya sendiri.
const checkPasswordStrength = (password, context = {}) => {
  const problems = [];
  if (typeof password !== "string") return ["Password wajib diisi"];

  if ([...password].length < MIN_LENGTH) problems.push(`Password minimal ${MIN_LENGTH} karakter`);
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    problems.push(`Password maksimal ${MAX_PASSWORD_BYTES} byte`);
  }
  if (!/[a-z]/.test(password)) problems.push("Password harus memuat huruf kecil");
  if (!/[A-Z]/.test(password)) problems.push("Password harus memuat huruf besar");
  if (!/\d/.test(password)) problems.push("Password harus memuat angka");
  if (!/[^A-Za-z0-9\s]/.test(password)) problems.push("Password harus memuat simbol");
  if (/[\u0000-\u001f\u007f]/.test(password)) problems.push("Password tidak boleh memuat karakter kontrol");
  if (/^\s|\s$/.test(password)) problems.push("Password tidak boleh diawali atau diakhiri spasi");

  const lowered = password.toLowerCase();
  if (COMMON.has(lowered.replace(/[^a-z0-9]/g, ""))) problems.push("Password terlalu umum");

  const local = String(context.email || "").split("@")[0].toLowerCase();
  if (local.length >= 4 && lowered.includes(local)) problems.push("Password tidak boleh memuat bagian dari email");

  return problems;
};

// Password sementara: 16 karakter, generator kriptografis (crypto.randomInt, tanpa modulo bias),
// tanpa karakter yang mudah tertukar (0/O, 1/l/I).
const GROUPS = [
  "abcdefghijkmnopqrstuvwxyz",
  "ABCDEFGHJKLMNPQRSTUVWXYZ",
  "23456789",
  "!@#$%^&*-_=+?",
];
const ALL = GROUPS.join("");

const generateTemporaryPassword = (length = 16) => {
  for (;;) {
    const chars = GROUPS.map((g) => g[crypto.randomInt(g.length)]);
    while (chars.length < length) chars.push(ALL[crypto.randomInt(ALL.length)]);
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const candidate = chars.join("");
    if (checkPasswordStrength(candidate).length === 0) return candidate;
  }
};

module.exports = { MIN_LENGTH, checkPasswordStrength, generateTemporaryPassword };
