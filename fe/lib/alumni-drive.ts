import { buildUrl } from "./api";
import { getAdminAuthorizationHeaders } from "./admin-auth";

const urlBerkas = (npm: string, jenis = "") =>
  buildUrl(`/admin/alumni-records/berkas/${encodeURIComponent(npm)}${jenis && `/${jenis}`}`);

export async function daftarBerkas(npm: string): Promise<string[]> {
  const res = await fetch(urlBerkas(npm), { headers: getAdminAuthorizationHeaders() });
  if (!res.ok) throw new Error(`Daftar berkas gagal dimuat (${res.status}).`);
  return (await res.json()).data;
}

export async function ambilBerkas(npm: string, jenis: string): Promise<Blob> {
  const res = await fetch(urlBerkas(npm, jenis), { headers: getAdminAuthorizationHeaders() });
  if (!res.ok) throw new Error("Berkas tidak bisa dibuka.");
  return res.blob();
}

export async function hapusBerkas(npm: string, jenis: string) {
  const res = await fetch(urlBerkas(npm, jenis), { method: "DELETE", headers: getAdminAuthorizationHeaders() });
  if (!res.ok) throw new Error(`Berkas gagal dihapus (${res.status}).`);
}

export async function kirimBerkas(npm: string, jenis: string, file: File, nama: string) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${urlBerkas(npm, jenis)}?nama=${encodeURIComponent(nama)}`, { method: "POST", headers: getAdminAuthorizationHeaders(), body: form });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || `Upload berkas gagal (${res.status}).`);
}

export type ItemDrive = { npm: string; nama: string; baris: [string, string][] };

export async function pratinjauPdf(item: ItemDrive): Promise<Blob> {
  const res = await fetch(buildUrl("/admin/alumni-records/preview"), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAdminAuthorizationHeaders() },
    body: JSON.stringify({ items: [item] }),
  });
  if (!res.ok) throw new Error(`Pratinjau gagal (${res.status}).`);
  return res.blob();
}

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
