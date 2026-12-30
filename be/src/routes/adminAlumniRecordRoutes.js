const express = require("express");
const { z } = require("zod");
const PDFDocument = require("pdfkit");
const multer = require("multer");
const drive = require("../services/googleDriveService");
const requireAdmin = require("../middleware/requireAdmin");
const { requirePage } = require("../middleware/requireModule");
const validate = require("../middleware/validate");

const schema = z.object({
  items: z
    .array(
      z.object({
        npm: z.string().regex(/^[A-Za-z0-9.-]{1,30}$/),
        nama: z.string().min(1).max(200),
        baris: z.array(z.tuple([z.string().max(60), z.string().max(2000)])).max(40),
      })
    )
    .min(1)
    .max(20),
});

const BAGIAN = [
  ["Data Pribadi", ["Jenis Kelamin", "Tempat lahir", "Tanggal lahir", "Telp", "Alamat"]],
  ["Data Akademik", ["Masa Studi", "Tahun Masuk", "Peminatan", "Tahun Lulus", "Sem Lulus", "Yudisium", "IPK", "SKS"]],
  ["Ijazah dan Transkrip", ["No Seri Ijazah", "No Transkrip", "No Seri Cetak", "Tanggal Dikeluarkan", "No SK BAN"]],
  ["Tugas Akhir", ["Judul Skripsi"]],
];
const BIRU = "#0b2a5b";

const buatPdf = (npm, nama, baris, { foto, ijazah } = {}) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const data = Object.fromEntries(baris);
    // Potongan alamat digabung jadi satu baris.
    data.Alamat = [
      data.Alamat,
      data.No && `No. ${data.No}`,
      data["RT/RW"] && `RT/RW ${data["RT/RW"]}`,
      data.Kelurahan,
      data.Kecamatan,
      data["Kab/Kodya"],
    ].filter(Boolean).join(", ");

    doc.rect(0, 0, doc.page.width, 100).fill(BIRU);
    doc.fillColor("white").font("Helvetica-Bold").fontSize(20).text("UNIVERSITAS LIA", 50, 32);
    doc.font("Helvetica").fontSize(11).text("Profil Alumni", 50, 60);
    doc.fillColor("#111827").font("Helvetica-Bold").fontSize(17).text(nama, 50, 122, { width: foto ? 385 : 495 });
    doc.font("Helvetica").fontSize(10).fillColor("#6b7280").text(`NPM ${npm}`);
    doc.moveDown(0.3).fillColor("#111827").text(`Jurusan: ${data.Jurusan || "-"}`, { width: foto ? 385 : 495 });
    doc.text(`Jenjang: ${data.Jenjang || "-"}`);

    const gambar = (buf, x, atas, fit) => {
      try {
        doc.image(buf, x, atas, { fit, align: "center" });
      } catch (error) {
        console.error("Gambar alumni tidak bisa dibaca:", error.message);
      }
    };
    if (foto) gambar(foto, 455, 115, [90, 120]);

    let y = foto ? Math.max(doc.y + 16, 250) : doc.y + 16;
    const pastikanMuat = (tinggi) => {
      if (y + tinggi > doc.page.height - 50) {
        doc.addPage();
        y = 50;
      }
    };

    for (const [judul, labels] of BAGIAN) {
      pastikanMuat(50);
      doc.font("Helvetica-Bold").fontSize(11).fillColor(BIRU).text(judul.toUpperCase(), 50, y);
      doc.moveTo(50, y + 17).lineTo(545, y + 17).lineWidth(1).stroke(BIRU);
      y += 25;
      for (const label of labels) {
        const nilai = data[label] || "-";
        doc.font("Helvetica").fontSize(10);
        const tinggi = doc.heightOfString(nilai, { width: 345 });
        pastikanMuat(tinggi);
        doc.fillColor("#6b7280").text(label, 50, y, { width: 140 });
        doc.fillColor("#111827").text(nilai, 200, y, { width: 345 });
        y += tinggi + 6;
      }
      y += 10;
    }
    if (ijazah) {
      doc.addPage();
      doc.font("Helvetica-Bold").fontSize(13).fillColor(BIRU).text("IJAZAH", 50, 50);
      gambar(ijazah, 50, 80, [495, 700]);
    }
    doc.end();
  });

// ---------- Berkas alumni (gambar), disimpan privat di Google Drive ----------
const JENIS = ["foto", "ijazah", "ktp", "akte", "skpi", "transkrip"];
const NPM = /^[A-Za-z0-9.-]{1,30}$/;
// Gambar: satu folder per mahasiswa di data-alumni-berkas/"NPM - Nama". PDF tetap di data-alumni.
const folderMahasiswa = async (npm, nama) => {
  const induk = await drive.ensureFolder("data-alumni-berkas");
  // Cari folder lama berdasarkan NPM, supaya ganti nama tidak membuat folder kedua.
  const hasil = await drive.listFiles({
    q: `'${induk}' in parents and name contains '${npm}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: "id,name",
  });
  const lama = (hasil.files || []).find((f) => f.name.startsWith(`${npm} - `));
  if (lama) return lama.id;
  drive.resetFolderCache(); // folder yang dihapus manual di Drive tidak dipakai lagi dari cache
  return drive.ensureFolder(`${npm} - ${nama.replace(/[\\/]/g, "-").trim()}`.slice(0, 120), induk);
};
// Dicari lewat penanda NPM, jadi file tetap ketemu walaupun dipindah folder.
const cariBerkas = async (npm, jenis) => {
  const hasil = await drive.listFiles({
    q: `trashed = false and appProperties has { key='berkasNpm' and value='${npm}' }` +
      (jenis ? ` and appProperties has { key='jenis' and value='${jenis}' }` : ""),
    fields: "id,mimeType,appProperties",
  });
  return hasil.files || [];
};
const ambilBerkas = async (npm, jenis) => {
  const [file] = await cariBerkas(npm, jenis);
  if (!file) return null;
  const res = await drive.downloadFile(file.id);
  return Buffer.from(await res.arrayBuffer());
};
const denganGambar = async (npm, nama, baris) =>
  buatPdf(npm, nama, baris, { foto: await ambilBerkas(npm, "foto"), ijazah: await ambilBerkas(npm, "ijazah") });
const tipeGambar = (b) => {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.length > 8 && b.subarray(1, 4).toString() === "PNG") return "image/png";
  return null;
};
const terima = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single("file");

const router = express.Router();
router.use(requireAdmin, requirePage("data-alumni"));
router.param("npm", (req, res, next, npm) =>
  NPM.test(npm) ? next() : res.status(400).json({ success: false, message: "NPM tidak valid." }));
router.param("jenis", (req, res, next, jenis) =>
  JENIS.includes(jenis) ? next() : res.status(400).json({ success: false, message: "Jenis berkas tidak valid." }));

router.get("/berkas/:npm", async (req, res, next) => {
  try {
    const files = await cariBerkas(req.params.npm);
    res.json({ success: true, data: files.map((f) => f.appProperties.jenis) });
  } catch (error) {
    next(error);
  }
});

router.get("/berkas/:npm/:jenis", async (req, res, next) => {
  try {
    const [file] = await cariBerkas(req.params.npm, req.params.jenis);
    if (!file) return res.status(404).json({ success: false, message: "Berkas belum ada." });
    const isi = await drive.downloadFile(file.id);
    res.set({ "Content-Type": file.mimeType, "Cache-Control": "no-store" });
    res.send(Buffer.from(await isi.arrayBuffer()));
  } catch (error) {
    next(error);
  }
});

router.delete("/berkas/:npm/:jenis", async (req, res, next) => {
  try {
    const files = await cariBerkas(req.params.npm, req.params.jenis);
    for (const f of files) await drive.removeFile(f.id, "trash");
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post("/berkas/:npm/:jenis", (req, res, next) => {
  terima(req, res, async (gagal) => {
    try {
      const tipe = req.file && tipeGambar(req.file.buffer);
      if (gagal || !tipe) {
        return res.status(400).json({ success: false, message: "Berkas harus JPG atau PNG, maksimal 5 MB." });
      }
      const { npm, jenis } = req.params;
      const nama = String(req.query.nama || "").slice(0, 200);
      if (!nama.trim()) return res.status(400).json({ success: false, message: "Nama alumni wajib diisi." });
      const folderId = await folderMahasiswa(npm, nama);
      const lama = await cariBerkas(npm, jenis);
      await drive.uploadFile({
        name: `${npm} - ${jenis}.${tipe === "image/png" ? "png" : "jpg"}`,
        mimeType: tipe,
        buffer: req.file.buffer,
        parentId: folderId,
        appProperties: { berkasNpm: npm, jenis },
      });
      for (const f of lama) await drive.removeFile(f.id, "trash").catch(() => {});
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });
});

// Pratinjau memakai pembuat PDF yang sama dengan upload, tanpa menyentuh Drive.
router.post("/preview", validate(schema), async (req, res, next) => {
  try {
    const { npm, nama, baris } = req.body.items[0];
    res.set({ "Content-Type": "application/pdf", "Cache-Control": "no-store" });
    res.send(await denganGambar(npm, nama, baris));
  } catch (error) {
    next(error);
  }
});

// Satu PDF per alumni. File lama dengan NPM yang sama dipindah ke Trash setelah yang baru berhasil.
router.post("/drive", validate(schema), async (req, res, next) => {
  try {
    const ok = [];
    const failed = [];
    for (const { npm, nama, baris } of req.body.items) {
      try {
        const folderId = await drive.ensureFolder("data-alumni");
        const lama = await drive.listFiles({
          q: `trashed = false and appProperties has { key='alumniNpm' and value='${npm}' }`,
          fields: "id",
        });
        await drive.uploadFile({
          name: `${npm} - ${nama.replace(/[\\/]/g, "-")}.pdf`,
          mimeType: "application/pdf",
          buffer: await denganGambar(npm, nama, baris),
          parentId: folderId,
          appProperties: { alumniNpm: npm },
        });
        ok.push(npm);
        for (const f of lama.files || []) await drive.removeFile(f.id, "trash").catch(() => {});
      } catch (error) {
        console.error("Upload PDF alumni gagal:", error.message);
        failed.push(npm);
      }
    }
    res.json({ success: true, data: { ok, failed } });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
