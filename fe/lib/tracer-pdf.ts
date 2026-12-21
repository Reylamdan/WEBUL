// Pembuat PDF laporan Tracer Study (admin). Tanpa library tambahan: file PDF ditulis langsung
// memakai font bawaan PDF (Helvetica), sehingga unduhan berjalan di browser tanpa dependensi baru.
import type { TracerExportData, TracerSubmission } from "./tracer-admin-api";
import type { TracerMetric } from "@/components/alumni/tracer-study/tracer-types";

// ======================================================================
// Pilihan laporan (dipakai juga oleh dialog "Unduh PDF")
// ======================================================================

export const F8_LABELS: Record<number, string> = {
  1: "Bekerja (penuh/paruh waktu)",
  2: "Belum memungkinkan bekerja",
  3: "Wiraswasta / wirausaha",
  4: "Melanjutkan pendidikan",
  5: "Mencari pekerjaan",
};

export type TracerColumnKey =
  | "fullName"
  | "nim"
  | "studyProgram"
  | "graduationYear"
  | "email"
  | "phone"
  | "surveyYear"
  | "submittedAt"
  | "f8"
  | "f14"
  | "f502"
  | "f505";

export interface TracerColumn {
  key: TracerColumnKey;
  label: string; // judul kolom di PDF
  group: "Data diri" | "Survei" | "Jawaban";
  weight: number; // lebar relatif kolom
  align?: "right";
  defaultOn: boolean;
}

// Email dan nomor HP tidak dicentang secara bawaan: data kontak hanya masuk PDF bila admin memilihnya.
export const TRACER_COLUMNS: TracerColumn[] = [
  { key: "fullName", label: "Nama", group: "Data diri", weight: 2.2, defaultOn: true },
  { key: "nim", label: "NIM", group: "Data diri", weight: 1.2, defaultOn: true },
  { key: "studyProgram", label: "Program Studi", group: "Data diri", weight: 2, defaultOn: true },
  { key: "graduationYear", label: "Tahun Lulus", group: "Data diri", weight: 0.9, defaultOn: true },
  { key: "email", label: "Email", group: "Data diri", weight: 2.4, defaultOn: false },
  { key: "phone", label: "No. HP", group: "Data diri", weight: 1.5, defaultOn: false },
  { key: "surveyYear", label: "Tahun Survei", group: "Survei", weight: 0.9, defaultOn: true },
  { key: "submittedAt", label: "Tanggal Isi", group: "Survei", weight: 1.3, defaultOn: false },
  { key: "f8", label: "F8 · Status Alumni", group: "Jawaban", weight: 2.3, defaultOn: true },
  { key: "f14", label: "F14", group: "Jawaban", weight: 0.6, align: "right", defaultOn: true },
  { key: "f502", label: "F502 (bulan)", group: "Jawaban", weight: 0.9, align: "right", defaultOn: true },
  { key: "f505", label: "F505 (Take Home Pay)", group: "Jawaban", weight: 1.6, align: "right", defaultOn: true },
];

export const TRACER_METRIC_CHOICES = [
  { key: "f8", label: "F8 · Status alumni saat ini" },
  { key: "f14", label: "F14 · Keselarasan horizontal" },
  { key: "f502", label: "F502 · Waktu mendapatkan pekerjaan" },
  { key: "f505", label: "F505 · Take home pay" },
];

export interface TracerPdfOptions {
  title: string;
  includeSummary: boolean;
  metricKeys: string[];
  includeTable: boolean;
  columns: TracerColumnKey[];
}

// ======================================================================
// Penulis PDF minimal (Helvetica, WinAnsi)
// ======================================================================

// Lebar karakter Helvetica / Helvetica-Bold (per 1000 satuan) untuk ASCII 32..126.
const W_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611,
  611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

// Karakter di luar Latin-1 yang ada di WinAnsi.
const WIN_ANSI: Record<number, number> = {
  0x20ac: 0x80,
  0x2026: 0x85,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
};

// Teks apa pun diubah menjadi byte WinAnsi; yang tidak dikenal menjadi "?".
function toBytes(input: string): number[] {
  const text = input
    .replace(/[≤]/g, "<=")
    .replace(/[≥]/g, ">=")
    .replace(/[    ]/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ");
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x20 && cp <= 0x7e) out.push(cp);
    else if (cp >= 0xa0 && cp <= 0xff) out.push(cp);
    else if (WIN_ANSI[cp] !== undefined) out.push(WIN_ANSI[cp]);
    else out.push(0x3f);
  }
  return out;
}

function byteWidth(byte: number, bold: boolean): number {
  if (byte >= 32 && byte <= 126) return (bold ? W_BOLD : W_REGULAR)[byte - 32];
  switch (byte) {
    case 0x97:
    case 0x85:
      return 1000;
    case 0x96:
      return 556;
    case 0x91:
    case 0x92:
      return bold ? 278 : 222;
    case 0x93:
    case 0x94:
      return bold ? 500 : 333;
    case 0x95:
      return 350;
    default:
      return bold ? 611 : 556; // huruf beraksen & lainnya: perkiraan lebar rata-rata
  }
}

export function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const byte of toBytes(text)) units += byteWidth(byte, bold);
  return (units * size) / 1000;
}

// Teks -> isi string literal PDF (ASCII murni: karakter khusus di-escape, byte tinggi pakai oktal).
function pdfString(text: string): string {
  let out = "";
  for (const byte of toBytes(text)) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`;
    else if (byte < 32 || byte > 126) out += `\\${byte.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(byte);
  }
  return out;
}

const num = (value: number) => (Math.round(value * 100) / 100).toString();

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => num(v / 255)).join(" ");
}

// Membagi teks menjadi baris yang muat dalam maxWidth; kata yang terlalu panjang dipotong per huruf.
export function wrapText(text: string, maxWidth: number, size: number, bold = false): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean === "") return [""];
  const lines: string[] = [];
  let line = "";

  const pushLongWord = (word: string) => {
    let piece = "";
    for (const ch of word) {
      if (piece !== "" && textWidth(piece + ch, size, bold) > maxWidth) {
        lines.push(piece);
        piece = ch;
      } else piece += ch;
    }
    return piece;
  };

  for (const word of clean.split(" ")) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (textWidth(candidate, size, bold) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line !== "") lines.push(line);
    line = textWidth(word, size, bold) <= maxWidth ? word : pushLongWord(word);
  }
  if (line !== "") lines.push(line);
  return lines;
}

class PdfDoc {
  readonly width: number;
  readonly height: number;
  private pages: string[][] = [];
  private current = -1;

  constructor(landscape: boolean) {
    // A4: 595 x 842 pt
    this.width = landscape ? 842 : 595;
    this.height = landscape ? 595 : 842;
  }

  get pageCount() {
    return this.pages.length;
  }

  addPage() {
    this.pages.push([]);
    this.current = this.pages.length - 1;
  }

  setPage(index: number) {
    this.current = index;
  }

  private op(line: string) {
    this.pages[this.current].push(line);
  }

  // y dihitung dari tepi ATAS halaman; teks digambar di garis dasar y.
  text(x: number, y: number, text: string, size: number, color: string, bold = false) {
    if (text === "") return;
    this.op(
      `BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${rgb(color)} rg ${num(x)} ${num(this.height - y)} Td (${pdfString(text)}) Tj ET`,
    );
  }

  textRight(xRight: number, y: number, text: string, size: number, color: string, bold = false) {
    this.text(xRight - textWidth(text, size, bold), y, text, size, color, bold);
  }

  rect(x: number, y: number, w: number, h: number, fill: string) {
    this.op(`${rgb(fill)} rg ${num(x)} ${num(this.height - y - h)} ${num(w)} ${num(h)} re f`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, thickness = 0.5) {
    this.op(
      `${rgb(color)} RG ${num(thickness)} w ${num(x1)} ${num(this.height - y1)} m ${num(x2)} ${num(this.height - y2)} l S`,
    );
  }

  // Menyusun berkas PDF. Semua isi ASCII, jadi panjang string = jumlah byte (offset xref akurat).
  toBlob(title: string): Blob {
    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    const object = (id: number, body: string) => {
      offsets[id] = out.length;
      out += `${id} 0 obj\n${body}\nendobj\n`;
    };

    const pageIds = this.pages.map((_, i) => 5 + i * 2);
    const infoId = 5 + this.pages.length * 2;

    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${this.pages.length} >>`);
    object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");

    this.pages.forEach((ops, i) => {
      const pageId = pageIds[i];
      const content = ops.join("\n");
      object(
        pageId,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] ` +
          `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId + 1} 0 R >>`,
      );
      object(pageId + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });

    object(infoId, `<< /Title (${pdfString(title)}) /Producer (Universitas LIA) >>`);

    const size = infoId + 1;
    const xrefAt = out.length;
    out += `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let id = 1; id < size; id += 1) out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    out += `trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 255;
    return new Blob([bytes], { type: "application/pdf" });
  }
}

// ======================================================================
// Tata letak laporan
// ======================================================================

const C = {
  brand: "#005b8c",
  ink: "#16222b",
  muted: "#5d6b76",
  line: "#d9e0e5",
  track: "#e8eef2",
  zebra: "#f4f7f9",
  white: "#ffffff",
};
const SERIES = ["#005b8c", "#1f9d8b", "#e0a526", "#d9604c", "#6b5fb5", "#7b8c97"];

const MARGIN_X = 40;
const HEADER_Y = 30; // garis bawah header halaman
const TOP = 52; // awal isi
const BOTTOM_PAD = 46; // ruang footer

const nf = new Intl.NumberFormat("id-ID");
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Jakarta" });
const longDateFormat = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" });

const rupiah = (value: number) => `Rp${nf.format(Math.round(value))}`;
const rupiahShort = (value: number) =>
  value >= 1_000_000 ? `Rp${(value / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt` : rupiah(value);
const pct = (value: number) => `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

function cellText(row: TracerSubmission, key: TracerColumnKey): string {
  switch (key) {
    case "fullName":
      return row.fullName;
    case "nim":
      return row.nim;
    case "studyProgram":
      return row.studyProgram;
    case "graduationYear":
      return String(row.graduationYear);
    case "email":
      return row.email;
    case "phone":
      return row.phone ?? "—";
    case "surveyYear":
      return String(row.surveyYear);
    case "submittedAt":
      return formatDate(row.submittedAt);
    case "f8":
      return row.f8 === null ? "—" : `${row.f8} · ${F8_LABELS[row.f8] ?? "Kode tidak dikenal"}`;
    case "f14":
      return row.f14 === null ? "—" : String(row.f14);
    case "f502":
      return row.f502 === null ? "—" : nf.format(row.f502);
    case "f505":
      return row.f505 === null ? "—" : rupiah(row.f505);
  }
}

function joinLimited(values: (string | number)[], limit = 8): string {
  if (values.length <= limit) return values.join(", ");
  return `${values.slice(0, limit).join(", ")}, +${values.length - limit} lainnya`;
}

export function buildTracerPdf(data: TracerExportData, options: TracerPdfOptions): Blob {
  const columns = TRACER_COLUMNS.filter((column) => options.columns.includes(column.key));
  const showTable = options.includeTable && columns.length > 0;
  const metrics = data.summary.metrics.filter((metric) => options.metricKeys.includes(metric.key));
  const showSummary = options.includeSummary;

  // Tabel lebar (banyak kolom) lebih rapi di halaman landscape.
  const doc = new PdfDoc(showTable && columns.length > 6);
  const contentW = doc.width - MARGIN_X * 2;
  const bottom = doc.height - BOTTOM_PAD;
  let y = TOP;

  const newPage = () => {
    doc.addPage();
    y = TOP;
  };
  const ensure = (height: number) => {
    if (y + height > bottom) newPage();
  };

  newPage();

  // ---------- Judul & cakupan ----------
  const title = options.title.trim() || "Laporan Tracer Study";
  for (const line of wrapText(title, contentW, 20, true)) {
    y += 20;
    doc.text(MARGIN_X, y, line, 20, C.brand, true);
    y += 4;
  }
  y += 6;

  const meta: string[] = [
    `Dicetak ${longDateFormat.format(new Date(data.generatedAt))}`,
    `Cakupan: ${nf.format(data.total)} alumni terpilih`,
    `Tahun survei: ${joinLimited(data.years)}`,
    `Program studi: ${data.programs.length ? joinLimited(data.programs, 6) : "—"}`,
  ];
  for (const item of meta) {
    for (const line of wrapText(item, contentW, 9.5)) {
      y += 12.5;
      doc.text(MARGIN_X, y, line, 9.5, C.muted);
    }
  }
  y += 10;
  doc.line(MARGIN_X, y, MARGIN_X + contentW, y, C.line, 0.8);
  y += 18;

  // ---------- Ringkasan statistik ----------
  if (showSummary) {
    const byKey = new Map(data.summary.metrics.map((m) => [m.key, m]));
    const bekerja = byKey.get("f8")?.items.find((item) => item.key === "bekerja");
    const f502 = byKey.get("f502");
    const f505 = byKey.get("f505");

    ensure(120);
    y += 14;
    doc.text(MARGIN_X, y, "Ringkasan Statistik", 14, C.ink, true);
    y += 12;

    const kpis = [
      { label: "TOTAL RESPONDEN", value: nf.format(data.summary.totalRespondents), hint: "alumni terpilih" },
      {
        label: "ALUMNI BEKERJA",
        value: bekerja ? pct(bekerja.percentage) : "–",
        hint: bekerja ? `${nf.format(bekerja.count)} alumni` : "",
      },
      {
        label: "WAKTU TUNGGU KERJA",
        value: f502?.average != null ? `${f502.average.toLocaleString("id-ID")} bln` : "–",
        hint: "rata-rata",
      },
      {
        label: "TAKE HOME PAY",
        value: f505?.average != null ? rupiahShort(f505.average) : "–",
        hint: "rata-rata / bulan",
      },
    ];
    const gap = 10;
    const boxW = (contentW - gap * 3) / 4;
    const boxH = 58;
    kpis.forEach((kpi, index) => {
      const x = MARGIN_X + index * (boxW + gap);
      doc.rect(x, y, boxW, boxH, C.zebra);
      doc.rect(x, y, boxW, 2.5, SERIES[index % SERIES.length]);
      doc.text(x + 10, y + 17, kpi.label, 7, C.muted, true);
      doc.text(x + 10, y + 37, kpi.value, 16, C.ink, true);
      doc.text(x + 10, y + 50, kpi.hint, 7.5, C.muted);
    });
    y += boxH + 22;

    for (const metric of metrics) drawMetric(metric);
  }

  function drawMetric(metric: TracerMetric) {
    const labelW = contentW * 0.46;
    const barX = MARGIN_X + labelW + 10;
    const valueW = 78;
    const barW = contentW - labelW - 10 - valueW - 8;
    const lineH = 10.5;

    const rows = metric.items.map((item) => ({ item, lines: wrapText(item.label, labelW, 8.5) }));
    const rowHeights = rows.map((row) => Math.max(row.lines.length * lineH, 12) + 7);
    const note =
      metric.filter && metric.key === "f14"
        ? "Hanya alumni yang bekerja"
        : `${nf.format(metric.answered)} dari ${nf.format(metric.totalRespondents)} responden menjawab`;
    const hasAverage = metric.type === "ranges" && metric.average != null;
    const total = 36 + rowHeights.reduce((a, b) => a + b, 0) + (hasAverage ? 20 : 0) + 18;

    ensure(total);

    // Judul kartu: kode + nama metrik
    const codeW = textWidth(metric.code, 8, true) + 12;
    doc.rect(MARGIN_X, y, codeW, 14, "#e3eef5");
    doc.text(MARGIN_X + 6, y + 10.5, metric.code, 8, C.brand, true);
    doc.text(MARGIN_X + codeW + 8, y + 11, metric.title, 11.5, C.ink, true);
    y += 26;
    doc.text(MARGIN_X, y, note, 8.5, C.muted);
    y += 10;

    if (metric.answered === 0) {
      y += 14;
      doc.text(MARGIN_X, y, "Belum ada jawaban untuk pertanyaan ini.", 9, C.muted);
      y += 18;
      return;
    }

    rows.forEach((row, index) => {
      const top = y + 5;
      row.lines.forEach((line, i) => doc.text(MARGIN_X, top + 8 + i * lineH, line, 8.5, C.ink));

      const barY = top + 1;
      doc.rect(barX, barY, barW, 8, C.track);
      const fillW = (barW * Math.min(Math.max(row.item.percentage, 0), 100)) / 100;
      if (fillW > 0) doc.rect(barX, barY, Math.max(fillW, 1.5), 8, SERIES[index % SERIES.length]);

      doc.textRight(
        MARGIN_X + contentW,
        top + 8,
        `${nf.format(row.item.count)} (${pct(row.item.percentage)})`,
        8.5,
        C.ink,
        true,
      );
      y += rowHeights[index];
    });

    if (hasAverage) {
      y += 6;
      const avg =
        metric.unit === "IDR"
          ? rupiahShort(metric.average as number)
          : `${(metric.average as number).toLocaleString("id-ID")} ${metric.unit ?? ""}`.trim();
      doc.text(MARGIN_X, y + 8, "Rata-rata:", 8.5, C.muted);
      doc.text(MARGIN_X + textWidth("Rata-rata: ", 8.5), y + 8, avg, 8.5, C.ink, true);
      y += 14;
    }
    y += 14;
  }

  // ---------- Tabel data responden ----------
  if (showTable) {
    const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
    const noW = 26;
    const widths = columns.map((column) => ((contentW - noW) * column.weight) / totalWeight);
    const PAD = 4;
    const FONT = 8.5;
    const LINE = 10.5;

    const drawHead = () => {
      const labels = columns.map((column, i) => wrapText(column.label, widths[i] - PAD * 2, FONT, true));
      const lines = Math.max(1, ...labels.map((l) => l.length));
      const h = lines * LINE + PAD * 2;
      doc.rect(MARGIN_X, y, contentW, h, C.brand);
      doc.text(MARGIN_X + PAD, y + PAD + 8, "No", FONT, C.white, true);
      let x = MARGIN_X + noW;
      columns.forEach((column, i) => {
        labels[i].forEach((line, k) => {
          const ty = y + PAD + 8 + k * LINE;
          if (column.align === "right") doc.textRight(x + widths[i] - PAD, ty, line, FONT, C.white, true);
          else doc.text(x + PAD, ty, line, FONT, C.white, true);
        });
        x += widths[i];
      });
      y += h;
    };

    ensure(110);
    if (showSummary || y > TOP + 4) y += 4;
    y += 14;
    doc.text(MARGIN_X, y, "Data Responden", 14, C.ink, true);
    const sub = `${nf.format(data.items.length)} data`;
    doc.textRight(MARGIN_X + contentW, y, sub, 9, C.muted);
    y += 12;
    drawHead();

    data.items.forEach((row, index) => {
      const cells = columns.map((column, i) => wrapText(cellText(row, column.key), widths[i] - PAD * 2, FONT));
      const rowH = Math.max(1, ...cells.map((c) => c.length)) * LINE + PAD * 2;

      if (y + rowH > bottom) {
        newPage();
        drawHead();
      }
      if (index % 2 === 1) doc.rect(MARGIN_X, y, contentW, rowH, C.zebra);
      doc.text(MARGIN_X + PAD, y + PAD + 8, String(index + 1), FONT, C.muted);
      let x = MARGIN_X + noW;
      columns.forEach((column, i) => {
        cells[i].forEach((line, k) => {
          const ty = y + PAD + 8 + k * LINE;
          if (column.align === "right") doc.textRight(x + widths[i] - PAD, ty, line, FONT, C.ink);
          else doc.text(x + PAD, ty, line, FONT, C.ink);
        });
        x += widths[i];
      });
      y += rowH;
      doc.line(MARGIN_X, y, MARGIN_X + contentW, y, C.line, 0.4);
    });
  }

  // ---------- Header & footer di setiap halaman ----------
  const total = doc.pageCount;
  for (let page = 0; page < total; page += 1) {
    doc.setPage(page);
    doc.text(MARGIN_X, 22, "UNIVERSITAS LIA", 9, C.brand, true);
    doc.text(MARGIN_X + textWidth("UNIVERSITAS LIA", 9, true) + 6, 22, "· Tracer Study", 9, C.muted);
    doc.line(MARGIN_X, HEADER_Y, MARGIN_X + contentW, HEADER_Y, C.line, 0.8);

    const footY = doc.height - 26;
    doc.line(MARGIN_X, footY - 12, MARGIN_X + contentW, footY - 12, C.line, 0.8);
    doc.text(MARGIN_X, footY, "Dokumen internal admin — memuat data alumni, jangan disebarluaskan.", 7.5, C.muted);
    doc.textRight(MARGIN_X + contentW, footY, `Halaman ${page + 1} dari ${total}`, 7.5, C.muted);
  }

  return doc.toBlob(title);
}

// Memicu unduhan di browser.
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
