import { buildUrl } from "./api";
import { getAdminAuthorizationHeaders } from "./admin-auth";

export type ItemDrive = { npm: string; nama: string; baris: [string, string][] };

/** Backend yang membuat PDF dan mengunggahnya memakai koneksi Drive yang sudah ada (maks. 20 per panggilan). */
export async function unggahAlumni(items: ItemDrive[]): Promise<{ ok: string[]; failed: string[] }> {
  const res = await fetch(buildUrl("/admin/alumni-records/drive"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAdminAuthorizationHeaders() },
    body: JSON.stringify({ items }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.success) throw new Error(body?.message || `Upload gagal (${res.status}).`);
  return body.data;
}
