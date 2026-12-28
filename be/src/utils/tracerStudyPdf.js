const PDFDocument = require("pdfkit");

const STATUS_LABELS = {
  1: "Bekerja (penuh waktu/paruh waktu)",
  2: "Belum memungkinkan bekerja (sakit, mengurus keluarga, dan/atau alasan lainnya)",
  3: "Wiraswasta/wirausaha/pekerja lepas",
  4: "Melanjutkan pendidikan",
  5: "Tidak bekerja tetapi sedang mencari pekerjaan",
};

const MATCH_LABELS = {
  1: "Sangat erat",
  2: "Erat",
  3: "Cukup erat",
  4: "Kurang erat",
  5: "Tidak sama sekali",
};

function sanitizeSegment(value, fallback, maxLen) {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen)
    .trim();
  return cleaned || fallback;
}

function buildTracerPdfFilename(fullName, nim) {
  const safeName = sanitizeSegment(fullName, "Alumni", 100);
  const safeNim = sanitizeSegment(nim, "tanpa-nim", 40);
  return `${safeName} - ${safeNim}.pdf`;
}

function formatSubmittedAt(date) {
  try {
    return `${date.toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Jakarta",
    })} WIB`;
  } catch {
    return date.toISOString();
  }
}

function drawSection(doc, title, rows) {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const labelWidth = 190;
  const valueWidth = width - labelWidth - 20;

  doc.moveDown(0.5);
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("#005b8c")
    .text(title, left, doc.y);

  doc
    .moveTo(left, doc.y + 4)
    .lineTo(left + width, doc.y + 4)
    .lineWidth(1)
    .strokeColor("#dce4e2")
    .stroke();

  let y = doc.y + 12;

  rows.forEach(([label, rawValue], idx) => {
    const value = String(rawValue ?? "-");
    const labelH = doc.font("Helvetica-Bold").fontSize(9.5).heightOfString(label, { width: labelWidth - 12 });
    const valueH = doc.font("Helvetica").fontSize(9.5).heightOfString(value, { width: valueWidth });
    const rowH = Math.max(labelH, valueH) + 14;

    if (y + rowH > doc.page.height - doc.page.margins.bottom - 30) {
      doc.addPage();
      y = doc.page.margins.top;
    }

    if (idx % 2 === 0) {
      doc.rect(left, y, width, rowH).fill("#f4f7f8");
    }

    doc
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .fillColor("#3b4d57")
      .text(label, left + 10, y + 7, { width: labelWidth - 12 });

    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#172a35")
      .text(value, left + labelWidth + 10, y + 7, { width: valueWidth });

    y += rowH;
  });

  doc.y = y + 8;
}

function generateTracerStudyPdf({ surveyYear, alumni, tracer, submittedAt = new Date() }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    // Header
    doc.rect(left, 40, width, 68).fill("#005b8c");
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor("#cce6f4")
      .text("UNIVERSITAS LIA", left + 18, 52);
    doc
      .font("Helvetica-Bold")
      .fontSize(16)
      .fillColor("#ffffff")
      .text("Formulir Tracer Study Alumni", left + 18, 67);
    doc
      .font("Helvetica")
      .fontSize(9.5)
      .fillColor("#e3f1f8")
      .text(`Tahun Survei ${surveyYear}  ·  Dikirim ${formatSubmittedAt(submittedAt)}`, left + 18, 89);

    doc.y = 124;

    drawSection(doc, "Data Diri Alumni", [
      ["Nama Lengkap", alumni.fullName],
      ["NIM", alumni.nim],
      ["Program Studi", alumni.studyProgram],
      ["Tahun Lulus", String(alumni.graduationYear)],
      ["Email", alumni.email],
      ["Nomor HP / WhatsApp", alumni.phone || "-"],
    ]);

    const tracerRows = [
      ["F8 · Status Saat Ini", STATUS_LABELS[tracer.f8] || String(tracer.f8 ?? "-")],
    ];

    if (tracer.f8 === 1 || tracer.f14 != null) {
      tracerRows.push([
        "F14 · Keselarasan Bidang Studi",
        MATCH_LABELS[tracer.f14] || "-",
      ]);
    }

    if (tracer.f502 != null) {
      tracerRows.push([
        "F502 · Waktu Tunggu Kerja",
        Number(tracer.f502) < 0
          ? "Sudah bekerja sebelum lulus"
          : `${tracer.f502} bulan setelah lulus`,
      ]);
    }

    if (tracer.f505 != null) {
      tracerRows.push([
        "F505 · Take Home Pay / Bulan",
        `Rp${Number(tracer.f505).toLocaleString("id-ID")}`,
      ]);
    }

    drawSection(doc, "Jawaban Tracer Study", tracerRows);

    doc.moveDown(1);
    doc
      .font("Helvetica")
      .fontSize(8.5)
      .fillColor("#64748b")
      .text("Dokumen ini dibuat otomatis oleh sistem Tracer Study Universitas LIA.", left, doc.y);

    doc.end();
  });
}

module.exports = {
  buildTracerPdfFilename,
  generateTracerStudyPdf,
};
