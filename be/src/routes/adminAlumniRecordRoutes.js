const express = require("express");
const { z } = require("zod");
const PDFDocument = require("pdfkit");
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
  ["Data Akademik", ["Jurusan", "Jenjang", "Peminatan", "Tahun Lulus", "Sem Lulus", "Yudisium", "IPK", "SKS"]],
  ["Ijazah dan Transkrip", ["No Seri Ijazah", "No Transkrip", "No Seri Cetak", "Tanggal Dikeluarkan", "No SK BAN"]],
  ["Tugas Akhir", ["Judul Skripsi"]],
];
const BIRU = "#0b2a5b";

const buatPdf = (npm, nama, baris) =>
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
    doc.fillColor("#111827").font("Helvetica-Bold").fontSize(17).text(nama, 50, 122, { width: 495 });
    doc.font("Helvetica").fontSize(10).fillColor("#6b7280").text(`NPM ${npm}`);

    let y = doc.y + 16;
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
    doc.end();
  });

const router = express.Router();
router.use(requireAdmin, requirePage("data-alumni"));

// Satu PDF per alumni. File lama dengan NPM yang sama dipindah ke Trash setelah yang baru berhasil.
router.post("/drive", validate(schema), async (req, res, next) => {
  try {
    const folderId = await drive.ensureFolder("data-alumni");
    const ok = [];
    const failed = [];
    for (const { npm, nama, baris } of req.body.items) {
      try {
        const lama = await drive.listFiles({
          q: `'${folderId}' in parents and trashed = false and appProperties has { key='alumniNpm' and value='${npm}' }`,
          fields: "id",
        });
        await drive.uploadFile({
          name: `${npm} - ${nama.replace(/[\\/]/g, "-")}.pdf`,
          mimeType: "application/pdf",
          buffer: await buatPdf(npm, nama, baris),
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
