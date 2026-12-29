"use client";

import { useEffect, useRef, useState } from "react";
import { readSheet } from "read-excel-file/browser";
import { unggahAlumni } from "@/lib/alumni-drive";
import { hapus, muat, simpan } from "@/lib/alumni-store";
import "@/components/admin/berita-terkini/berita-admin.css";

// Urutan dan nama kolom mengikuti file buku lulusan (Expr1 kosong, tidak dipakai).
const KOLOM = {
  jurusan: "Jurusan", jenjang: "Jenjang", npm: "NPM", nama: "NAMA",
  tempatLahir: "Tempat lahir", tanggalLahir: "Tanggal lahir", skBan: "No SK BAN", ijazah: "No Seri Ijazah",
  semester: "Sem Lulus", tahun: "Tahun Lulus", tanggalKeluar: "Tanggal Dikeluarkan", yudisium: "Yudisium",
  ipk: "IPK", sks: "SKS", seriCetak: "No Seri Cetak", transkrip: "No Transkrip", gender: "J_Kel",
  alamat: "Alamat", rtrw: "RT/RW", nomor: "No", kelurahan: "Kelurahan", kecamatan: "Kecamatan",
  kota: "Kab/Kodya", telp: "Telp", judul: "judul_skripsi", peminatan: "Peminatan",
};
type Isi = Record<keyof typeof KOLOM, string>;
type Alumni = Isi & { tanda?: "Baru" | "Diperbarui"; waktu?: number };
const LAMA_TANDA = 7 * 24 * 60 * 60 * 1000;
const PER_PAGE = 25;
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

function cetak(o: Alumni) {
  const w = window.open("", "_blank");
  if (!w) return alert("Izinkan pop-up untuk mencetak PDF.");
  const d = w.document;
  d.title = `Profil Alumni ${o.npm}`;
  d.body.style.fontFamily = "Arial, sans-serif";
  const add = (tag: string, text: string) => d.body.appendChild(Object.assign(d.createElement(tag), { textContent: text }));
  add("h2", "Universitas LIA - Profil Alumni");
  for (const [key, label] of Object.entries(KOLOM)) add("p", `${tampil(label)}: ${o[key as keyof Isi] || "-"}`);
  w.print();
}

export default function DataAlumniPage() {
  const [data, setData] = useState<Alumni[]>([]);
  const [info, setInfo] = useState("");
  const [filter, setFilter] = useState({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "" });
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

  async function uploadDrive() {
    const antrean = data.filter((o) => terpilih.has(o.npm));
    stop.current = false;
    let selesai = 0;
    try {
      let gagal = 0;
      for (let i = 0; i < antrean.length && !stop.current; i += 20) {
        setProses(`Mengunggah ${selesai} dari ${antrean.length}…`);
        const hasil = await unggahAlumni(antrean.slice(i, i + 20).map((o) => ({
          npm: o.npm,
          nama: o.nama,
          baris: Object.entries(KOLOM).map(([k, label]): [string, string] => [tampil(label), o[k as keyof Isi]]),
        })));
        tandai(hasil.ok, false);
        selesai += hasil.ok.length;
        gagal += hasil.failed.length;
        if (!hasil.ok.length) throw new Error("Upload ke Drive gagal, cek terminal backend.");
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
      ubah({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "" });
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
    setForm(null);
    if (diedit) {
      const baru: Alumni = { ...o, npm: diedit.npm, tanda: "Diperbarui", waktu: Date.now() };
      ganti(data.map((x) => (x.npm === diedit.npm ? baru : x)), `Data ${o.nama} diperbarui`);
      return;
    }
    if (data.some((x) => x.npm === o.npm)) {
      setForm("baru");
      return setError("NPM sudah terdaftar.");
    }
    ubah({ q: o.npm, tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "" });
    ganti([{ ...o, tanda: "Baru", waktu: Date.now() }, ...data], `${o.nama} ditambahkan`);
  }

  const q = filter.q.trim().toLowerCase();
  const list = data.filter((o) =>
    (!q || o.nama.toLowerCase().includes(q) || o.npm.includes(q)) &&
    (!filter.tahun || o.tahun === filter.tahun) &&
    (!filter.jurusan || o.jurusan === filter.jurusan) &&
    (!filter.jenjang || o.jenjang === filter.jenjang) &&
    (!filter.gender || o.gender === filter.gender) &&
    (!filter.tanda || labelTanda(o) === filter.tanda))
    .sort((a, b) => a.tahun.localeCompare(b.tahun) || a.nama.localeCompare(b.nama));
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));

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
        <select aria-label="Data baru" value={filter.tanda} onChange={(e) => ubah({ tanda: e.target.value })}>
          <option value="">Semua data</option>
          <option value="Baru">Baru ditambahkan (7 hari)</option>
          <option value="Diperbarui">Baru diperbarui (7 hari)</option>
        </select>
        <button type="button" className="aa-btn aa-btn-secondary" onClick={() => ubah({ q: "", tahun: "", jurusan: "", jenjang: "", gender: "", tanda: "" })}>Reset</button>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <div className="aa-card-box"><p>Alumni sesuai filter</p><strong className="text-3xl">{list.length}</strong><p>dari {data.length}</p></div>
        {(["jurusan", "jenjang", "gender"] as const).map((key) => (
          <div key={key} className="aa-card-box">
            {hitung(list, key).map(([v, n]) => <p key={v} className="flex justify-between"><span>{v}</span><strong>{n}</strong></p>)}
          </div>
        ))}
      </div>

      <div className="aa-filters">
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!!proses || !list.length} onClick={() => tandai(list.map((o) => o.npm), true)}>Pilih semua hasil ({list.length})</button>
        <button type="button" className="aa-btn aa-btn-secondary" disabled={!!proses || !terpilih.size} onClick={() => setTerpilih(new Set())}>Batal pilih</button>
        <button type="button" className="aa-btn aa-btn-primary" disabled={!!proses || !terpilih.size} onClick={uploadDrive}>Upload ke Drive ({terpilih.size})</button>
        {proses && <span role="status">{proses} Jangan tutup halaman ini.</span>}
        {proses && <button type="button" className="aa-btn aa-btn-secondary" onClick={() => { stop.current = true; }}>Hentikan</button>}
      </div>

      <div className="aa-table-wrap">
        <table className="aa-table">
          <thead><tr><th>Pilih</th><th>NPM</th><th>Nama</th><th>Jenis Kelamin</th><th>Jurusan</th><th>Jenjang</th><th>Tahun Lulus</th><th>Aksi</th></tr></thead>
          <tbody>
            {list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((o) => (
              <tr key={o.npm}>
                <td><input type="checkbox" aria-label={`Pilih ${o.nama}`} disabled={!!proses} checked={terpilih.has(o.npm)} onChange={(e) => tandai([o.npm], e.target.checked)} /></td>
                <td>{o.npm}</td><td>
                  {o.nama}
                  {labelTanda(o) && (
                    <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${o.tanda === "Baru" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{o.tanda}</span>
                  )}
                </td><td>{o.gender || "-"}</td><td>{o.jurusan}</td><td>{o.jenjang}</td><td>{o.tahun}</td>
                <td><button type="button" className="aa-btn aa-btn-secondary aa-btn-sm" onClick={() => setPilih(o)}>Detail</button>
                  <button type="button" className="aa-btn aa-btn-secondary aa-btn-sm ml-2" disabled={!!proses} onClick={() => { setError(""); setForm(o); }}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="aa-empty">{data.length ? "Tidak ada data yang cocok." : "Belum ada data. Impor file Excel dulu."}</p>}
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
          <form className="aa-modal max-h-[85vh] overflow-y-auto" onSubmit={simpanForm} aria-label={diedit ? "Edit alumni" : "Tambah alumni"}>
            <h2 className="aa-section-title">{diedit ? "Edit Alumni" : "Tambah Alumni"}</h2>
            {Object.entries(KOLOM).map(([key, label]) => (
              <label key={key} className="my-2 block">
                {tampil(label)}
                <input name={key} className="block w-full rounded border px-3 py-2 read-only:bg-gray-100"
                  defaultValue={diedit?.[key as keyof Isi] ?? ""}
                  readOnly={!!diedit && key === "npm"}
                  required={WAJIB.includes(key)}
                  placeholder={key === "tahun" ? "2025/2026" : undefined}
                  pattern={key === "tahun" ? "\\d{4}/\\d{4}" : undefined}
                  list={key === "jurusan" || key === "jenjang" ? `opsi-${key}` : undefined} />
              </label>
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

      {pilih && (
        <div className="aa-modal-backdrop" onClick={() => setPilih(null)}>
          <div className="aa-modal max-h-[85vh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Detail alumni" onClick={(e) => e.stopPropagation()}>
            <h2 className="aa-section-title">{pilih.nama}</h2>
            {Object.entries(KOLOM).map(([key, label]) => (
              <p key={key}><strong>{tampil(label)}:</strong> {pilih[key as keyof Isi] || "-"}</p>
            ))}
            <div className="aa-modal-actions">
              <button type="button" className="aa-btn aa-btn-secondary" onClick={() => setPilih(null)}>Tutup</button>
              <button type="button" className="aa-btn aa-btn-primary" onClick={() => cetak(pilih)}>Simpan PDF</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
