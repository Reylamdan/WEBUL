import { puckHandler } from "@puckeditor/cloud-client";
import { MASTER_ROLE } from "@/lib/admin-access";
import { verifyCookieHeader } from "@/lib/admin-server";

// Endpoint untuk plugin "Build with AI" di editor halaman kustom. Plugin di browser mengirim permintaan ke
// sini, lalu server meneruskannya ke Puck Cloud memakai PUCK_API_KEY (rahasia, hanya ada di server).
//
// Endpoint ini memakai KREDIT berbayar, jadi dijaga ketat:
//   1. sesi admin diverifikasi ke backend (cookie HttpOnly), sama seperti halaman admin lain;
//   2. hanya admin utama (sama seperti pengelolaan Halaman Kustom di backend);
//   3. permintaan lintas situs ditolak (Origin harus sama dengan host);
//   4. hanya mode "assembly": AI hanya boleh menyusun halaman dari komponen yang sudah didefinisikan
//      developer. Mode "design" (AI membuat komponen/skrip sendiri) dimatikan.
// Hasil AI tetap lewat validasi backend saat disimpan, jadi data yang tidak sah tetap ditolak.

// Catatan: tidak memakai `export const dynamic` karena proyek ini mengaktifkan cacheComponents (Next.js 16).
// Handler POST selalu dijalankan per permintaan, jadi tidak pernah di-cache.

const AI_CONTEXT = [
  "Kamu membantu staf Universitas LIA menyusun halaman website resmi universitas.",
  "Tulis semua teks dalam bahasa Indonesia yang formal, jelas, dan ringkas.",
  "Jangan mengarang fakta: nama orang, tanggal, angka, biaya, alamat, nomor telepon, atau email. Bila staf belum memberi datanya, tulis penanda yang jelas seperti [isi tanggal acara] agar mudah diganti.",
  "Jangan mengisi kolom gambar atau tautan video; staf akan mengunggahnya sendiri.",
  "Tautan hanya boleh berupa alamat internal yang diawali / atau alamat https://. Jangan membuat tautan tebakan.",
  "Komponen Hero hanya boleh dipakai satu kali dan harus paling atas. Gunakan Section, Dua kolom, dan Tiga kolom untuk menata tampilan, dan jangan menumpuk lebih dari tiga tingkat.",
  "Halaman harus rapi dan tidak terlalu ramai: pakai seperlunya, jangan memenuhi halaman dengan banyak komponen.",
].join(" ");

async function handle(request: Request): Promise<Response> {
  const fail = (status: number, message: string) => Response.json({ success: false, message }, { status });

  // Tolak permintaan lintas situs.
  const origin = request.headers.get("origin");
  if (origin) {
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === request.headers.get("host");
    } catch {
      sameHost = false;
    }
    if (!sameHost) return fail(403, "Permintaan ditolak.");
  }

  const verified = await verifyCookieHeader(request.headers.get("cookie") ?? "");
  if (!verified) return fail(401, "Sesi admin tidak valid. Silakan masuk kembali.");
  if (verified.admin.role !== MASTER_ROLE) return fail(403, "Fitur ini hanya untuk admin utama.");

  if (!process.env.PUCK_API_KEY) {
    return fail(503, "Fitur AI belum dikonfigurasi (PUCK_API_KEY belum diisi di server frontend).");
  }

  return puckHandler(request, {
    ai: {
      mode: "assembly",
      context: AI_CONTEXT,
    },
  });
}

// Plugin hanya memakai POST.
export { handle as POST };
