"use client";

import { EmptyState } from "@/components/admin/empty-state";
import { useEffect, useRef, useState } from "react";
import { readSheet } from "read-excel-file/browser";
import { Bar } from "@/components/charts/bar";
import { BarChart } from "@/components/charts/bar-chart";
import { BarXAxis } from "@/components/charts/bar-x-axis";
import { Grid } from "@/components/charts/grid";
import { ChartTooltip } from "@/components/charts/tooltip";
import { ambilBerkas, daftarBerkas, hapusBerkas, kirimBerkas, pratinjauPdf, unggahAlumni } from "@/lib/alumni-drive";
import { hapus, muat, simpan } from "@/lib/alumni-store";
import "@/components/admin/berita-terkini/berita-admin.css";

// Urutan dan nama kolom mengikuti file buku lulusan (Expr1 kosong, tidak dipakai).
const KOLOM = {
  jurusan: "Jurusan", jenjang: "Jenjang", npm: "NPM", nama: "NAMA",
  tempatLahir: "Tempat lahir", tanggalLahir: "Tanggal lahir", skBan: "No SK BAN", ijazah: "No Seri Ijazah",
  semester: "Sem Lulus", tahun: "Tahun Lulus", tanggalKeluar: "Tanggal Dikeluarkan", yudisium: "Yudisium",
  ipk: "IPK", sks: "SKS", seriCetak: "No Seri Cetak", transkrip: "No Transkrip", gender: "J_Kel",
  tahunMasuk: "Tahun Masuk", alamat: "Alamat", rtrw: "RT/RW", nomor: "No", kelurahan: "Kelurahan", kecamatan: "Kecamatan",
  kota: "Kab/Kodya", telp: "Telp", judul: "judul_skripsi", peminatan: "Peminatan",
};
type Isi = Record<keyof typeof KOLOM, string>;
type Alumni = Isi & { tanda?: "Baru" | "Diperbarui"; waktu?: number };
const LAMA_TANDA = 7 * 24 * 60 * 60 * 1000;
const PER_PAGE = 25;
const WARNA = ["#005b8c", "#1f9d8b", "#e0a526", "#d9604c", "#6b5fb5", "#7b8c97"]; // sama dengan Tracer Study
const WAJIB: string[] = ["npm", "nama", "jurusan", "jenjang", "tahun"];
const NAMA_LABEL: Record<string, string> = { NAMA: "Nama", J_Kel: "Jenis Kelamin", judul_skripsi: "Judul Skripsi" };
const tampil = (kolom: string) => NAMA_LABEL[kolom] ?? kolom;

function parse(rows: unknown[][]) {
  const head = (rows[0] ?? []).map((v) => String(v ?? "").trim().toLowerCase());
  const cols = Object.entries(KOLOM).map(([key, label]) => [key, label, head.indexOf(label.toLowerCase())] as const);
  const missing = cols.filter((c) => WAJIB.includes(c[0]) && c[2] < 0).map((c) => c[1]);
  if (missing.length) throw new Error(`Kolom wajib tidak ditemukan: ${missing.join(", ")}`);

  const data = new Map<string, Alumni>();
  let skipped = 0;
  for (const row of rows.slice(1)) {
    const o = Object.fromEntries(cols.map(([key, , i]) => [key, i < 0 ? "" : String(row[i] ?? "").trim()])) as Isi;
    if (!o.npm || !o.nama || data.has(o.npm)) skipped++;
    else data.set(o.npm, o);
  }
  return { data: [...data.values()], skipped };
}

// Data baru ditambahkan; NPM yang sama diperbarui, kolom kosong tidak menimpa data lama.
function gabung(lama: Alumni[], baru: Alumni[]) {
  const map = new Map(lama.map((o) => [o.npm, o]));
  let tambah = 0, ubah = 0;
  const waktu = Date.now();
  for (const o of baru) {
    const prev = map.get(o.npm);
    const next = { ...prev, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v || !prev)) } as Alumni;
    if (!prev) {
      tambah++;
      if (lama.length) Object.assign(next, { tanda: "Baru", waktu });
    } else if (Object.keys(KOLOM).some((k) => prev[k as keyof typeof KOLOM] !== next[k as keyof typeof KOLOM])) {
      ubah++;
      Object.assign(next, { tanda: "Diperbarui", waktu });
    }
    map.set(o.npm, next);
  }
  return { data: [...map.values()], tambah, ubah };
}

function hitung(data: Alumni[], key: keyof Isi) {
  const m = new Map<string, number>();
  for (const o of data) m.set(o[key] || "-", (m.get(o[key] || "-") ?? 0) + 1);
  return [...m].sort((a, b) => a[0].localeCompare(b[0]));
}

// Susunan form: kolom teks per bagian, lalu kotak gambar yang berkaitan.
const BAGIAN_FORM: { judul: string; kolom: (keyof typeof KOLOM)[]; berkas: [jenis: string, label: string][] }[] = [
  {
    judul: "Data Pribadi",
    kolom: ["npm", "nama", "gender", "tempatLahir", "tanggalLahir", "telp", "alamat", "rtrw", "nomor", "kelurahan", "kecamatan", "kota"],
    berkas: [["foto", "Foto Profil"], ["ktp", "KTP"], ["akte", "Akte Kelahiran"]],
  },
  {
    judul: "Data Akademik",
    kolom: ["jurusan", "jenjang", "peminatan", "tahunMasuk", "tahun", "semester", "yudisium", "ipk", "sks", "judul"],
    berkas: [["skpi", "SKPI"]],
  },
  {
    judul: "Ijazah dan Transkrip",
    kolom: ["ijazah", "seriCetak", "skBan", "tanggalKeluar", "transkrip"],
    berkas: [["ijazah", "Scan Ijazah"], ["transkrip", "Transkrip Akhir"]],
  },
];

function BerkasTersimpan({ npm, jenis, label }: { npm: string; jenis: string; label: string }) {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("Memuat…");
  const [terhapus, setTerhapus] = useState(false);

  useEffect(() => {
    let aktif = true;
    let alamat = "";
    ambilBerkas(npm, jenis)
      .then((blob) => {
        if (!aktif) return;
        alamat = URL.createObjectURL(blob);
        setUrl(alamat);
      })
      .catch(() => { if (aktif) setStatus("Gambar tidak bisa dimuat."); });
    return () => { aktif = false; if (alamat) URL.revokeObjectURL(alamat); };
  }, [npm, jenis]);

  async function hapus() {
    if (!confirm(`Hapus ${label}? File dipindah ke Trash Google Drive.`)) return;
    setStatus("Menghapus…");
    try {
      await hapusBerkas(npm, jenis);
      setTerhapus(true);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Berkas gagal dihapus.");
    }
  }

  if (terhapus) return <p className="text-sm text-gray-600">{label} sudah dihapus.</p>;
  return (
    <figure className="rounded-lg border p-2 text-center">
      {url ? (
        <a href={url} target="_blank" title="Buka ukuran penuh">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={label} className="h-28 w-full object-contain" />
        </a>
      ) : (
        <p className="flex h-28 items-center justify-center text-sm text-gray-600">{status}</p>
      )}
      <figcaption className="text-sm font-semibold">{label}</figcaption>
      <button type="button" className="text-sm text-red-700 underline" onClick={hapus}>Hapus</button>
    </figure>
  );
}

function KotakGambar({ jenis, label, npm }: { jenis: string; label: string; npm: string | null }) {
  const [pilihan, setPilihan] = useState<{ nama: string; url: string } | null>(null);
  useEffect(() => () => { if (pilihan) URL.revokeObjectURL(pilihan.url); }, [pilihan]);
  return (
    <div className="flex flex-col gap-2">
      {npm && <BerkasTersimpan npm={npm} jenis={jenis} label={label} />}
      <label className="relative flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border-2 border-dashed border-gray-300 p-2 text-center hover:border-blue-700 hover:bg-blue-50">
        {pilihan && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pilihan.url} alt={`Pratinjau ${label}`} className="h-24 w-full object-contain" />
        )}
        <span className="font-semibold">{npm ? `Ganti ${label}` : `+ ${label}`}</span>
        <span className="w-full truncate text-sm text-gray-600">{pilihan?.nama ?? "JPG/PNG, maks. 5 MB"}</span>
        <input type="file" name={`berkas-${jenis}`} accept="image/jpeg,image/png" className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            setPilihan(file ? { nama: file.name, url: URL.createObjectURL(file) } : null);
          }} />
      </label>
    </div>
  );
}

// Jumlah semester yang ditempuh, atau 0 kalau tidak bisa dihitung.
function jumlahSemester(o: Alumni) {
  const masuk = Number((o.tahunMasuk || o.npm).slice(0, 4));
  const lulus = Number(o.tahun.slice(0, 4));
  const sem = o.semester.toLowerCase();
  const jumlah = (lulus - masuk) * 2 + (sem === "genap" ? 2 : 1);
  return masuk < 1950 || !lulus || jumlah < 1 || !["ganjil", "genap"].includes(sem) ? 0 : jumlah;
}

const tahunStudi = (semester: number) => `${String(semester / 2).replace(".", ",")} tahun`;

function masaStudi(o: Alumni) {
  const n = jumlahSemester(o);
  return !n ? "Tidak diketahui" : n <= 8 ? "Lulusan tepat waktu" : "Lulusan masa studi";
}

const lamaStudi = (o: Alumni) => (jumlahSemester(o) ? tahunStudi(jumlahSemester(o)) : "-");

const keItem = (o: Alumni) => ({
  npm: o.npm,
  nama: o.nama,
  baris: [
    ...Object.entries(KOLOM).map(([k, label]): [string, string] => [tampil(label), o[k as keyof Isi] ?? ""]),
    ["Masa Studi", `${lamaStudi(o)} (${masaStudi(o)})`] as [string, string],
  ],
});

export default function DataAlumniPage() {
  const [data, setData] = useState<Alumni[]>([]);
  const [info, setInfo] = useState("");
  const [filter, setFilter] = useState({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "", masa: "", lama: "" });
  const [page, setPage] = useState(1);
  const [pilih, setPilih] = useState<Alumni | null>(null);

  // null = form tertutup, "baru" = tambah, objek = edit
  const [form, setForm] = useState<Alumni | "baru" | null>(null);
  const diedit = form && form !== "baru" ? form : null;
  const [error, setError] = useState("");

  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const [proses, setProses] = useState("");
  const stop = useRef(false);

  function tandai(npms: string[], on: boolean) {
    setTerpilih((lama) => {
      const s = new Set(lama);
      for (const n of npms) if (on) s.add(n); else s.delete(n);
      return s;
    });
  }

  const [pratinjau, setPratinjau] = useState<{ daftar: Alumni[]; i: number; url: string } | null>(null);

  const [berkasAda, setBerkasAda] = useState<{ npm: string; jenis: string[]; gagal?: string }>({ npm: "", jenis: [] });
  const muatBerkas = (npm: string) => {
    setBerkasAda({ npm: "", jenis: [] });
    daftarBerkas(npm)
      .then((jenis) => setBerkasAda({ npm, jenis }))
      .catch((e) => setBerkasAda({ npm, jenis: [], gagal: e instanceof Error ? e.message : "Daftar berkas gagal dimuat." }));
  };

  async function lihat(daftar: Alumni[], i: number) {
    if (pratinjau?.url) URL.revokeObjectURL(pratinjau.url);
    setPratinjau({ daftar, i, url: "" });
    try {
      const url = URL.createObjectURL(await pratinjauPdf(keItem(daftar[i])));
      setPratinjau({ daftar, i, url });
    } catch (e) {
      setPratinjau(null);
      setInfo(e instanceof Error ? e.message : "Pratinjau gagal.");
    }
  }

  function tutupPratinjau() {
    if (pratinjau?.url) URL.revokeObjectURL(pratinjau.url);
    setPratinjau(null);
  }

  async function uploadDrive(antrean: Alumni[]) {
    stop.current = false;
    let selesai = 0;
    try {
      let gagal = 0;
      for (let i = 0; i < antrean.length && !stop.current; i += 20) {
        setProses(`Mengunggah ${selesai} dari ${antrean.length}…`);
        const hasil = await unggahAlumni(antrean.slice(i, i + 20).map(keItem));
        tandai(hasil.ok, false);
        selesai += hasil.ok.length;
        gagal += hasil.failed.length;
        if (!hasil.ok.length) throw new Error("Unggah ke Drive gagal, cek terminal backend.");
      }
      setInfo(`${selesai} PDF tersimpan di folder data-alumni${gagal ? `, ${gagal} gagal (masih tercentang)` : ""}.`);
    } catch (e) {
      setInfo(`${e instanceof Error ? e.message : "Upload gagal."} ${selesai} dari ${antrean.length} terunggah. Sisanya masih tercentang.`);
    } finally {
      setProses("");
    }
  }

  const [siap, setSiap] = useState(false);
  const [sekarang] = useState(() => Date.now());

  useEffect(() => {
    muat<Alumni>()
      .then((d) => setData(d ?? []))
      .catch(() => setInfo("Data tersimpan tidak bisa dibuka."))
      .finally(() => setSiap(true));
  }, []);

  async function ganti(baru: Alumni[], pesan: string) {
    setData(baru);
    try {
      await simpan(baru);
      setInfo(`${pesan}. Tersimpan di browser ini.`);
    } catch {
      setInfo(`${pesan}, tetapi GAGAL disimpan dan akan hilang saat dimuat ulang.`);
    }
  }

  async function kosongkan() {
    if (!confirm("Hapus semua data alumni yang tersimpan di browser ini?")) return;
    await hapus();
    setData([]);
    setTerpilih(new Set());
    setInfo("Data di browser ini sudah dihapus.");
  }

  const labelTanda = (o: Alumni) => (o.tanda && o.waktu && sekarang - o.waktu < LAMA_TANDA ? o.tanda : "");

  const ubah = (patch: Partial<typeof filter>) => { setFilter({ ...filter, ...patch }); setPage(1); };

  async function impor(file?: File) {
    if (!file) return;
    setInfo("Membaca file…");
    try {
      const hasil = parse(await readSheet(file));
      const g = gabung(data, hasil.data);
      const ringkas = `${g.tambah} data baru, ${g.ubah} diperbarui, ${hasil.skipped} baris dilewati`;
      if (data.length && !confirm(`${ringkas}. Lanjutkan?`)) return setInfo("Impor dibatalkan.");
      ubah({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "", masa: "", lama: "" });
      await ganti(g.data, ringkas);
    } catch (e) {
      setInfo(e instanceof Error ? e.message : "File tidak bisa dibaca.");
    }
  }

  function simpanForm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const o = Object.fromEntries(Object.keys(KOLOM).map((k) => [k, String(f.get(k) ?? "").trim()])) as Isi;
    if (!o.npm || !o.nama) return setError("NPM dan nama wajib diisi.");
    const berkas = BAGIAN_FORM.flatMap((b) => b.berkas)
      .map(([jenis]) => [jenis, f.get(`berkas-${jenis}`) as File] as const)
      .filter(([, file]) => file.size > 0);
    if (berkas.some(([, file]) => file.size > 5 * 1024 * 1024)) return setError("Ukuran tiap gambar maksimal 5 MB.");
    const kirim = async (npm: string) => {
      const gagal: string[] = [];
      for (const [jenis, file] of berkas) await kirimBerkas(npm, jenis, file, o.nama).catch(() => gagal.push(jenis));
      if (berkas.length) setInfo(gagal.length ? `Data tersimpan, tetapi berkas gagal diunggah: ${gagal.join(", ")}.` : `Data dan ${berkas.length} berkas tersimpan.`);
    };
    setForm(null);
    if (diedit) {
      const baru: Alumni = { ...o, npm: diedit.npm, tanda: "Diperbarui", waktu: Date.now() };
      ganti(data.map((x) => (x.npm === diedit.npm ? baru : x)), `Data ${o.nama} diperbarui`).then(() => kirim(diedit.npm));
      return;
    }
    if (data.some((x) => x.npm === o.npm)) {
      setForm("baru");
      return setError("NPM sudah terdaftar.");
    }
    ubah({ q: o.npm, tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "", masa: "", lama: "" });
    ganti([{ ...o, tanda: "Baru", waktu: Date.now() }, ...data], `${o.nama} ditambahkan`).then(() => kirim(o.npm));
  }

  const q = filter.q.trim().toLowerCase();
  // "dasar" = sebelum dipilih lama studinya, supaya semua kotak durasi tetap tampil.
  const dasar = data.filter((o) =>
    (!q || o.nama.toLowerCase().includes(q) || o.npm.includes(q)) &&
    (!filter.tahun || o.tahun === filter.tahun) &&
    (!filter.jurusan || o.jurusan === filter.jurusan) &&
    (!filter.jenjang || o.jenjang === filter.jenjang) &&
    (!filter.gender || o.gender === filter.gender) &&
    (!filter.tanda || labelTanda(o) === filter.tanda) &&
    (!filter.masa || masaStudi(o) === filter.masa))
    .sort((a, b) => a.tahun.localeCompare(b.tahun) || a.nama.localeCompare(b.nama));
  const list = filter.lama ? dasar.filter((o) => String(jumlahSemester(o)) === filter.lama) : dasar;
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  // Angkatan = tahun masuk (kolom Tahun Masuk, atau 4 digit awal NPM).
  const angkatan = (o: Alumni) => (o.tahunMasuk || o.npm).slice(0, 4);
  const prodi = (o: Alumni) => `${o.jurusan} - ${o.jenjang}`;
  const daftarAngkatan = [...new Set(list.map(angkatan))].sort();
  const daftarProdi = [...new Set(list.map(prodi))].sort();
  const warnaProdi = (p: string) => WARNA[daftarProdi.indexOf(p) % WARNA.length];
  const grafik = daftarAngkatan.map((a) => {
    const isi = list.filter((o) => angkatan(o) === a);
    return { label: a, ...Object.fromEntries(daftarProdi.map((p) => [p, isi.filter((o) => prodi(o) === p).length])) };
  });

  return (
    <section className="aa-page">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Pengelolaan Data Alumni</h1>
          <p className="aa-subtitle">Impor buku lulusan (.xlsx), lalu cari berdasarkan tahun lulus, nama, atau NPM.</p>
        </div>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!siap || !!proses} onClick={() => { setError(""); setForm("baru"); }}>Tambah Alumni</button>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!data.length || !!proses} onClick={kosongkan}>Hapus Data</button>
        <label className="aa-btn aa-btn-primary">
          Impor Excel
          <input type="file" accept=".xlsx" hidden disabled={!siap || !!proses} onChange={(e) => { impor(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      </header>
      {info && <p className="aa-notice" role="status">{info}</p>}

      <div className="aa-filters">
        <input aria-label="Cari nama atau NPM" placeholder="Cari nama atau NPM" value={filter.q} onChange={(e) => ubah({ q: e.target.value })} />
        {([["tahun", "Semua tahun lulus"], ["jurusan", "Semua jurusan"], ["jenjang", "Semua jenjang"], ["gender", "Semua jenis kelamin"]] as const).map(([key, label]) => (
          <select key={key} aria-label={label} value={filter[key]} onChange={(e) => ubah({ [key]: e.target.value })}>
            <option value="">{label}</option>
            {hitung(data, key).map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
          </select>
        ))}
        <select aria-label="Masa studi" value={filter.masa} onChange={(e) => ubah({ masa: e.target.value })}>
          <option value="">Semua masa studi</option>
          <option value="Lulusan tepat waktu">Lulusan tepat waktu</option>
          <option value="Lulusan masa studi">Lulusan masa studi</option>
        </select>
        <select aria-label="Data baru" value={filter.tanda} onChange={(e) => ubah({ tanda: e.target.value })}>
          <option value="">Semua data</option>
          <option value="Baru">Baru ditambahkan (7 hari)</option>
          <option value="Diperbarui">Baru diperbarui (7 hari)</option>
        </select>
        <button type="button" className="aa-btn aa-btn-secondary" onClick={() => ubah({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "", masa: "", lama: "" })}>Atur ulang</button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl bg-blue-900 p-5 text-white shadow-sm">
          <p className="text-sm">Alumni sesuai filter</p>
          <strong className="text-5xl">{list.length.toLocaleString("id-ID")}</strong>
          <p className="text-sm">dari {data.length.toLocaleString("id-ID")} alumni</p>
        </div>
        {([["jurusan", "Jurusan"], ["jenjang", "Jenjang"], ["gender", "Jenis Kelamin"]] as const).map(([key, judul]) => (
          <div key={key} className="rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-semibold text-blue-900">{judul}</h2>
            {hitung(list, key).map(([v, n]) => (
              <div key={v} className="mb-3">
                <div className="flex justify-between text-sm">
                  <span>{v}</span>
                  <span><strong>{n.toLocaleString("id-ID")}</strong> ({Math.round((n / list.length) * 100)}%)</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-gray-100">
                  <div className="h-2 rounded-full bg-blue-700" style={{ width: `${(n / list.length) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="aa-card-box">
        <h2 className="aa-section-title">Lama studi</h2>
        <div className="mb-3 flex flex-wrap gap-6">
          {["Lulusan tepat waktu", "Lulusan masa studi"].map((k) => (
            <p key={k}>{k}: <strong>{dasar.filter((o) => masaStudi(o) === k).length}</strong></p>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {[...dasar.reduce((m, o) => m.set(jumlahSemester(o), (m.get(jumlahSemester(o)) ?? 0) + 1), new Map<number, number>())]
            .sort((a, b) => a[0] - b[0])
            .map(([sem, n]) => (
              <button key={sem} type="button" aria-pressed={filter.lama === String(sem)}
                className={`cursor-pointer rounded border p-2 text-left hover:border-blue-700 ${filter.lama === String(sem) ? "border-blue-700 bg-blue-50 ring-2 ring-blue-700" : ""}`}
                onClick={() => {
                  ubah({ lama: filter.lama === String(sem) ? "" : String(sem) });
                  document.getElementById("tabel-alumni")?.scrollIntoView({ behavior: "smooth" });
                }}>
                <p className="text-sm text-gray-600">{sem ? tahunStudi(sem) : "Tidak diketahui"}</p>
                <strong className="text-xl">{n}</strong> orang
              </button>
            ))}
        </div>
      </div>

      {filter.lama && (
        <p className="aa-notice" role="status">
          Menampilkan {list.length} orang dengan lama studi {Number(filter.lama) ? tahunStudi(Number(filter.lama)) : "tidak diketahui"}.{" "}
          <button type="button" className="font-semibold underline" onClick={() => ubah({ lama: "" })}>Tampilkan semua</button>
        </p>
      )}

      <div className="aa-card-box">
        <h2 className="aa-section-title">Jumlah per prodi tiap angkatan</h2>
        <div className="mb-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {daftarProdi.map((p) => (
            <span key={p} className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm" style={{ background: warnaProdi(p) }} />
              {p}
            </span>
          ))}
        </div>
        {grafik.length > 0 && (
          <div className="overflow-x-auto">
            <div style={{ minWidth: 720 }}>
              <BarChart data={grafik} xDataKey="label" aspectRatio="5 / 2" animationDuration={1100}
                animationEasing="cubic-bezier(0.85, 0, 0.15, 1)" barGap={0.3} stacked>
                <Grid horizontal />
                {daftarProdi.map((p) => (
                  <Bar key={p} dataKey={p} fill={warnaProdi(p)} lineCap={4} stackGap={2} fadedOpacity={0.3} />
                ))}
                <BarXAxis />
                <ChartTooltip />
              </BarChart>
            </div>
          </div>
        )}
      </div>

      <div className="aa-filters">
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!!proses || !list.length} onClick={() => tandai(list.map((o) => o.npm), true)}>Pilih semua hasil ({list.length})</button>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!!proses || !terpilih.size} onClick={() => setTerpilih(new Set())}>Batal pilih</button>
        <button type="button" className="aa-btn aa-btn-primary" disabled={!!proses || !terpilih.size} onClick={() => lihat(data.filter((o) => terpilih.has(o.npm)), 0)}>Preview &amp; Upload PDF ({terpilih.size})</button>
        {proses && <span role="status">{proses} Jangan tutup halaman ini.</span>}
        {proses && <button type="button" className="aa-btn aa-btn-secondary" onClick={() => { stop.current = true; }}>Hentikan</button>}
      </div>

      <div id="tabel-alumni" className="aa-table-wrap">
        <table className="aa-table">
          <thead><tr><th>Pilih</th><th>NPM</th><th>Nama</th><th>Jenis Kelamin</th><th>Jurusan</th><th>Jenjang</th><th>Tahun Lulus</th><th>Masa Studi</th><th>Aksi</th></tr></thead>
          <tbody>
            {list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((o) => (
              <tr key={o.npm}>
                <td><input type="checkbox" aria-label={`Pilih ${o.nama}`} disabled={!!proses} checked={terpilih.has(o.npm)} onChange={(e) => tandai([o.npm], e.target.checked)} /></td>
                <td>{o.npm}</td><td>
                  {o.nama}
                  {labelTanda(o) && (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-sm font-semibold ${o.tanda === "Baru" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{o.tanda}</span>
                  )}
                </td><td>{o.gender || "-"}</td><td>{o.jurusan}</td><td>{o.jenjang}</td><td>{o.tahun}</td><td>{lamaStudi(o)}<div className="text-sm text-gray-600">{masaStudi(o)}</div></td>
                <td><button type="button" className="aa-btn aa-btn-secondary aa-btn-sm" onClick={() => { muatBerkas(o.npm); setPilih(o); }}>Detail</button>
                  <button type="button" className="aa-btn aa-btn-secondary aa-btn-sm ml-2" disabled={!!proses} onClick={() => { setError(""); muatBerkas(o.npm); setForm(o); }}>Ubah</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <EmptyState filtered={Boolean(data.length)} onAdd={siap && !proses ? () => setForm("baru") : undefined} label="Tambah alumni" />}
      </div>

      <div className="aa-pagination">
        <button type="button" className="aa-btn aa-btn-secondary" disabled={page <= 1} onClick={() => setPage(1)}>Awal</button>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Sebelumnya</button>
        <span className="aa-page-info">{page} / {pages}</span>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Berikutnya</button>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={page >= pages} onClick={() => setPage(pages)}>Akhir</button>
      </div>

      {form && (
        <div className="aa-modal-backdrop">
          <form className="aa-modal max-h-[85vh] overflow-y-auto" style={{ maxWidth: 820, width: "100%" }} onSubmit={simpanForm} aria-label={diedit ? "Edit alumni" : "Tambah alumni"}>
            <h2 className="aa-section-title">{diedit ? "Edit Alumni" : "Tambah Alumni"}</h2>
            {BAGIAN_FORM.map((bagian) => (
              <fieldset key={bagian.judul} className="mb-5 rounded-xl border p-4">
                <legend className="px-2 font-semibold text-blue-900">{bagian.judul}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {bagian.kolom.map((key) => (
                    <label key={key} className={`block text-sm ${key === "alamat" || key === "judul" ? "sm:col-span-2" : ""}`}>
                      {tampil(KOLOM[key])}{WAJIB.includes(key) && <span className="text-red-600"> *</span>}
                      <input name={key} className="mt-1 block w-full rounded border px-3 py-2 read-only:bg-gray-100"
                        defaultValue={diedit?.[key] ?? ""}
                        readOnly={!!diedit && key === "npm"}
                        required={WAJIB.includes(key)}
                        placeholder={key === "tahun" || key === "tahunMasuk" ? "2025/2026" : key === "semester" ? "Ganjil / Genap" : undefined}
                        pattern={key === "tahun" || key === "tahunMasuk" ? "\\d{4}/\\d{4}" : key === "semester" ? "Ganjil|Genap" : undefined}
                        list={key === "jurusan" || key === "jenjang" ? `opsi-${key}` : undefined} />
                    </label>
                  ))}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {bagian.berkas.map(([jenis, nama]) => (
                    <KotakGambar key={`${diedit?.npm}-${jenis}`} jenis={jenis} label={nama}
                      npm={diedit && berkasAda.npm === diedit.npm && berkasAda.jenis.includes(jenis) ? diedit.npm : null} />
                  ))}
                </div>
              </fieldset>
            ))}
            {(["jurusan", "jenjang"] as const).map((key) => (
              <datalist key={key} id={`opsi-${key}`}>
                {hitung(data, key).map(([v]) => <option key={v} value={v} />)}
              </datalist>
            ))}
            {error && <p className="text-red-700" role="alert">{error}</p>}
            <div className="aa-modal-actions">
              <button type="button" className="aa-btn aa-btn-secondary" onClick={() => setForm(null)}>Batal</button>
              <button type="submit" className="aa-btn aa-btn-primary">Simpan</button>
            </div>
          </form>
        </div>
      )}

      {pratinjau && (
        <div className="aa-modal-backdrop">
          <div className="aa-modal flex h-[90vh] w-full max-w-3xl flex-col gap-3" style={{ maxWidth: 800 }} role="dialog" aria-modal="true" aria-label="Pratinjau PDF">
            <h2 className="aa-section-title">{pratinjau.daftar[pratinjau.i].nama} ({pratinjau.i + 1} dari {pratinjau.daftar.length})</h2>
            {pratinjau.url
              ? <iframe title="Pratinjau PDF" src={pratinjau.url} className="w-full flex-1 border" />
              : <p className="flex-1">Menyiapkan pratinjau…</p>}
            <div className="aa-modal-actions">
              <button type="button" className="aa-btn aa-btn-secondary" onClick={tutupPratinjau}>Tutup</button>
              {pratinjau.daftar.length > 1 && (
                <>
                  <button type="button" className="aa-btn aa-btn-secondary" disabled={!pratinjau.url || pratinjau.i === 0} onClick={() => lihat(pratinjau.daftar, pratinjau.i - 1)}>Sebelumnya</button>
                  <button type="button" className="aa-btn aa-btn-secondary" disabled={!pratinjau.url || pratinjau.i === pratinjau.daftar.length - 1} onClick={() => lihat(pratinjau.daftar, pratinjau.i + 1)}>Berikutnya</button>
                </>
              )}
              {pratinjau.url && (
                <a className="aa-btn aa-btn-secondary" href={pratinjau.url} download={`${pratinjau.daftar[pratinjau.i].npm} - ${pratinjau.daftar[pratinjau.i].nama}.pdf`}>Unduh</a>
              )}
              <button type="button" className="aa-btn aa-btn-primary" disabled={!!proses} onClick={() => { const antrean = pratinjau.daftar; tutupPratinjau(); uploadDrive(antrean); }}>
                Unggah ke Drive ({pratinjau.daftar.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {pilih && (
        <div className="aa-modal-backdrop" onClick={() => setPilih(null)}>
          <div className="aa-modal max-h-[85vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Detail alumni" onClick={(e) => e.stopPropagation()}>
            <h2 className="aa-section-title">{pilih.nama}</h2>
            <h3 className="mb-2 font-semibold text-blue-900">Berkas</h3>
            {berkasAda.npm === pilih.npm && berkasAda.gagal && <p className="text-red-700" role="alert">{berkasAda.gagal}</p>}
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {BAGIAN_FORM.flatMap((b) => b.berkas).map(([jenis, nama]) =>
                berkasAda.npm === pilih.npm && berkasAda.jenis.includes(jenis) ? (
                  <BerkasTersimpan key={`${pilih.npm}-${jenis}`} npm={pilih.npm} jenis={jenis} label={nama} />
                ) : (
                  <div key={jenis} className="flex h-40 flex-col items-center justify-center rounded-lg border border-dashed text-center">
                    <span className="font-semibold">{nama}</span>
                    <span className="text-sm text-gray-600">{berkasAda.npm !== pilih.npm ? "Memuat…" : berkasAda.gagal ? "Tidak bisa dimuat" : "Belum ada"}</span>
                  </div>
                ),
              )}
            </div>
            {Object.entries(KOLOM).map(([key, label]) => (
              <p key={key}><strong>{tampil(label)}:</strong> {pilih[key as keyof Isi] || "-"}</p>
            ))}
            <div className="aa-modal-actions">
              <button type="button" className="aa-btn aa-btn-secondary" onClick={() => setPilih(null)}>Tutup</button>
              <button type="button" className="aa-btn aa-btn-primary" onClick={() => { setPilih(null); lihat([pilih], 0); }}>Pratinjau PDF</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
