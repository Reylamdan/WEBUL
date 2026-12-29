import { ApiError, buildUrl } from "@/lib/api";

export type AdminModule =
  | "beranda"
  | "profil"
  | "akademik"
  | "pmb"
  | "kehidupan_kampus"
  | "alumni"
  | "lpm"
  | "asisten_ai"
  | "laporan_rektor"
  /** Hanya penanda tampilan untuk menu pengaturan akun (khusus admin_utama; backend yang menegakkan). */
  | "pengaturan";

type AdminIdentity = {
  id: string;
  name: string;
  email: string;
  /** Kunci role dari backend, mis. "admin_utama", "admin_profil". */
  role: string;
  /** Nama role untuk ditampilkan, mis. "Admin Profil". */
  roleLabel: string;
  /** Modul yang boleh dikelola role ini. Dipakai menyaring menu & halaman. */
  modules: AdminModule[];
  /** Halaman yang boleh dibuka (sama dengan `id` menu di admin-nav-data.ts). */
  pages: string[];
};

export type AdminProfile = AdminIdentity & {
  lastLoginAt: string | null;
  createdAt: string | null;
};

export type AdminSession = {
  expiresAt: string;
  csrfToken: string;
  admin: AdminProfile;
};

type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  code?: string;
  data?: T;
  errors?: Array<{ field?: string; message: string }>;
};

type LoginResponse = {
  expiresAt: string;
  csrfToken: string;
  admin: AdminIdentity;
};

type CurrentAdminResponse = {
  csrfToken: string;
  admin: AdminProfile;
};

// Sesi login = cookie HttpOnly yang diatur backend (tidak terbaca JavaScript). Yang ada di memori halaman
// hanya token CSRF (bukan kredensial) untuk header X-CSRF-Token pada request yang mengubah data.
// Sengaja TIDAK disimpan di localStorage/sessionStorage: dimuat ulang dari server pada setiap muat halaman.
let csrfToken = "";

export function setAdminCsrfToken(token: string): void {
  csrfToken = token;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAdminIdentity(value: unknown): value is AdminIdentity {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    typeof value.role === "string" &&
    typeof value.roleLabel === "string" &&
    Array.isArray(value.modules) &&
    value.modules.every((item) => typeof item === "string") &&
    Array.isArray(value.pages) &&
    value.pages.every((item) => typeof item === "string")
  );
}

function isAdminProfile(value: unknown): value is AdminProfile {
  return (
    isAdminIdentity(value) &&
    (typeof (value as AdminProfile).lastLoginAt === "string" || (value as AdminProfile).lastLoginAt === null) &&
    (typeof (value as AdminProfile).createdAt === "string" || (value as AdminProfile).createdAt === null)
  );
}

/** Dipanggil saat sesi tidak lagi berlaku di server (401): bersihkan state dan arahkan ke login. */
const SESSION_EXPIRED_EVENT = "webul-admin-session-expired";

export function notifySessionExpired(): void {
  csrfToken = "";
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

export function onSessionExpired(listener: () => void): () => void {
  window.addEventListener(SESSION_EXPIRED_EVENT, listener);
  return () => window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
}

export async function adminAuthRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(buildUrl(path), {
      cache: "no-store",
      credentials: "same-origin",
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.method && init.method !== "GET" ? getAdminAuthorizationHeaders() : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.",
      0,
      "NETWORK_ERROR",
    );
  }

  let envelope: ApiEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as ApiEnvelope<T>;
  } catch {
    envelope = null;
  }

  if (!response.ok || !envelope || envelope.success !== true || envelope.data === undefined) {
    const details = envelope?.errors?.map((item) => item.message).join(" ");
    throw new ApiError(
      [envelope?.message, details].filter(Boolean).join(": ") ||
        "Respons backend tidak valid. Silakan coba lagi.",
      response.status,
      envelope?.code ?? "INVALID_API_RESPONSE",
    );
  }

  return envelope.data;
}

export async function authenticateAdmin(email: string, password: string): Promise<AdminSession> {
  const login = await adminAuthRequest<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  if (
    !isRecord(login) ||
    typeof login.csrfToken !== "string" ||
    !login.csrfToken ||
    typeof login.expiresAt !== "string" ||
    !Number.isFinite(Date.parse(login.expiresAt)) ||
    !isAdminIdentity(login.admin)
  ) {
    throw new ApiError(
      "Respons login backend tidak sesuai format yang diharapkan.",
      502,
      "INVALID_LOGIN_RESPONSE",
    );
  }

  // Verifikasi bahwa cookie sesi benar-benar terpasang dan diterima backend sebelum masuk ke halaman admin.
  const current = await fetchCurrentAdmin();
  if (current.admin.id !== login.admin.id) {
    throw new ApiError("Akun tidak memiliki akses administrator.", 403, "ADMIN_VERIFICATION_FAILED");
  }

  return { expiresAt: login.expiresAt, csrfToken: current.csrfToken, admin: current.admin };
}

/** Membaca sesi dari server (cookie HttpOnly ikut terkirim otomatis). Juga memperbarui token CSRF di memori. */
export async function fetchCurrentAdmin(): Promise<{ admin: AdminProfile; csrfToken: string }> {
  const current = await adminAuthRequest<CurrentAdminResponse>("/auth/me");
  if (!isRecord(current) || !isAdminProfile(current.admin) || typeof current.csrfToken !== "string") {
    throw new ApiError("Respons verifikasi administrator tidak sesuai format.", 502, "INVALID_ADMIN_RESPONSE");
  }
  csrfToken = current.csrfToken;
  return { admin: current.admin, csrfToken: current.csrfToken };
}

/** Keluar: backend mencabut sesi (baris database) lalu menghapus cookie. Gagal jaringan tetap membersihkan state lokal. */
export async function logoutAdmin(): Promise<void> {
  try {
    await adminAuthRequest<Record<string, never>>("/auth/logout", { method: "POST", body: "{}" });
  } catch (error) {
    // 401 = sesi sudah tidak berlaku (sama dengan sudah keluar). Error lain dilempar agar UI bisa memberi tahu.
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  } finally {
    csrfToken = "";
  }
}

/** Header untuk request admin: token CSRF (cookie sesi dikirim otomatis oleh browser). */
export function getAdminAuthorizationHeaders(): Record<string, string> {
  return csrfToken ? { "X-CSRF-Token": csrfToken } : {};
}

// ---- Pengelolaan akun & password (khusus admin_utama; backend menolak role lain dengan 403) ----

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  isActive: boolean;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
  isSelf: boolean;
  canManagePassword: boolean;
  canManage: boolean;
  pages: string[];
};

export async function listAdminAccounts(): Promise<AdminAccount[]> {
  const data = await adminAuthRequest<{ accounts: AdminAccount[] }>("/admin/admin-accounts");
  return data.accounts;
}

/** Tanpa newPassword, backend membuat password sementara dan mengembalikannya sekali. */
export async function createAdminAccount(input: {
  name: string;
  email: string;
  pages: string[];
  newPassword?: string;
  confirmPassword?: string;
}): Promise<{ account: AdminAccount; temporaryPassword?: string }> {
  return adminAuthRequest("/admin/admin-accounts", { method: "POST", body: JSON.stringify(input) });
}

export async function updateAdminAccount(
  id: string,
  changes: { name?: string; email?: string; pages?: string[]; isActive?: boolean },
): Promise<void> {
  await adminAuthRequest(`/admin/admin-accounts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
}

export async function deleteAdminAccount(id: string): Promise<void> {
  await adminAuthRequest(`/admin/admin-accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function setAdminPassword(
  id: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  await adminAuthRequest(`/admin/admin-accounts/${encodeURIComponent(id)}/password`, {
    method: "PUT",
    body: JSON.stringify({ newPassword, confirmPassword }),
  });
}

/** Password sementara hanya ada di respons ini. Jangan disimpan di storage. */
export async function createTemporaryAdminPassword(id: string): Promise<string> {
  const data = await adminAuthRequest<{ temporaryPassword: string }>(
    `/admin/admin-accounts/${encodeURIComponent(id)}/temporary-password`,
    { method: "POST", body: "{}" },
  );
  return data.temporaryPassword;
}

export async function changeOwnAdminPassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  await adminAuthRequest("/admin/admin-accounts/me/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
  });
  csrfToken = "";
}

/**
 * Memantau SEMUA panggilan fetch ke /api/admin/* dan /api/auth/me selama shell admin aktif: bila server menjawab
 * 401 (sesi dicabut/kedaluwarsa/akun nonaktif), sesi dianggap berakhir dan pengguna dialihkan ke login.
 * Hanya membaca status; body respons tidak disentuh.
 */
export function installSessionExpiryWatcher(): () => void {
  const originalFetch = window.fetch;
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const response = await originalFetch(...args);
    if (response.status === 401) {
      const input = args[0];
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, window.location.origin);
      if (
        path.origin === window.location.origin &&
        (path.pathname.startsWith("/api/admin/") || path.pathname === "/api/auth/me")
      ) {
        notifySessionExpired();
      }
    }
    return response;
  };
  return () => {
    window.fetch = originalFetch;
  };
}
