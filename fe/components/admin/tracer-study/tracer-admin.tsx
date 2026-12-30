"use client";

import { LoadError } from "@/components/admin/load-error";
import { EmptyState } from "@/components/admin/empty-state";
import { Register } from "@/components/admin/workspace";
import { useEffect, useId, useRef, useState } from "react";
import { TracerStudy } from "@/components/alumni/tracer-study";
import { errorMessage } from "@/lib/api";
import { useApi, useDebouncedValue } from "@/lib/use-api";
import { EXPORT_MAX_IDS, adminTracerSource, tracerAdminApi, type TracerSubmission } from "@/lib/tracer-admin-api";
import {
  F8_LABELS,
  TRACER_COLUMNS,
  TRACER_METRIC_CHOICES,
  buildTracerPdf,
  downloadBlob,
  type TracerColumnKey,
} from "@/lib/tracer-pdf";
// Gaya dasar (aa-*) ada di app/admin/admin.css; aa-modal-wide dan aa-hint ada di file berikut.
import "@/components/admin/berita-terkini/berita-admin.css";
import "./tracer-admin.css";

const PAGE_LIMIT = 20;

// Grafik memuat ringkasan terpisah dari daftar. Tangani kegagalan di dalam grafik.
const chartSource: typeof adminTracerSource = {
  ...adminTracerSource,
  async fetchSummary(params, signal) {
    try {
      const summary = await adminTracerSource.fetchSummary(params, signal);
      if (Number.isFinite(summary?.totalRespondents) && Array.isArray(summary.metrics) &&
          summary.metrics.every(metric => typeof metric?.title === "string" &&
            Array.isArray(metric.items) && metric.items.every(item =>
              typeof item?.label === "string" && Number.isFinite(item.count) && Number.isFinite(item.percentage)))) {
        return summary;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }
    throw new Error("Ringkasan belum dapat ditampilkan. Data dari server tidak tersedia atau tidak lengkap.");
  },
};

const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const formatNumber = (value: number | null) => (value === null ? "—" : value.toLocaleString("id-ID"));
const dateTime = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const formatDateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
};

// ---------- Dialog "Unduh PDF" ----------

function ExportDialog({
  ids,
  onClose,
  onDone,
}: {
  ids: string[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const uid = useId();
  const [title, setTitle] = useState("Laporan Tracer Study");
  const [includeSummary, setIncludeSummary] = useState(true);
  const [metricKeys, setMetricKeys] = useState<Set<string>>(() => new Set(TRACER_METRIC_CHOICES.map((m) => m.key)));
  const [includeTable, setIncludeTable] = useState(true);
  const [columns, setColumns] = useState<Set<TracerColumnKey>>(
    () => new Set(TRACER_COLUMNS.filter((column) => column.defaultOn).map((column) => column.key)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(set: Set<T>, value: T, apply: (next: Set<T>) => void) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    apply(next);
  };

  const tooMany = ids.length > EXPORT_MAX_IDS;
  const nothingSelected = (!includeSummary && !includeTable) || (includeSummary && metricKeys.size === 0 && !includeTable);
  const tableEmpty = includeTable && columns.size === 0;
  const contact = includeTable && (columns.has("email") || columns.has("phone"));
  const canDownload = !busy && !tooMany && !nothingSelected && !tableEmpty;

  async function submit(submitEvent: React.FormEvent) {
    submitEvent.preventDefault();
    if (!canDownload) return;
    setBusy(true);
    setError(null);
    try {
      const data = await tracerAdminApi.exportData(ids);
      const blob = buildTracerPdf(data, {
        title,
        includeSummary,
        metricKeys: [...metricKeys],
        includeTable,
        columns: [...columns],
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `tracer-study-${stamp}.pdf`);
      onDone(`PDF berisi ${data.total.toLocaleString("id-ID")} data berhasil diunduh.`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const groups = ["Data diri", "Survei", "Jawaban"] as const;

  return (
    <div className="aa-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form aria-labelledby={`${uid}-title`} aria-modal="true" className="aa-modal aa-modal-wide" onSubmit={submit} role="dialog">
        <h2 className="aa-modal-title" id={`${uid}-title`}>
          Unduh Data sebagai PDF
        </h2>
        <p className="aa-subtitle">
          <strong>{ids.length.toLocaleString("id-ID")} data</strong> terpilih. Tentukan bagian laporan dan kolom yang ingin dimuat.
        </p>

        <label className="aa-field">
          <span>Judul laporan</span>
          <input maxLength={120} onChange={(e) => setTitle(e.target.value)} value={title} />
        </label>

        <fieldset className="tsa-fieldset">
          <legend>Bagian laporan</legend>
          <label className="tsa-check">
            <input checked={includeSummary} onChange={(e) => setIncludeSummary(e.target.checked)} type="checkbox" />
            <span>
              <strong>Ringkasan statistik</strong>
              <small className="aa-hint"> — dihitung dari data terpilih saja</small>
            </span>
          </label>
          {includeSummary && (
            <div className="tsa-check-grid tsa-indent">
              {TRACER_METRIC_CHOICES.map((metric) => (
                <label className="tsa-check" key={metric.key}>
                  <input
                    checked={metricKeys.has(metric.key)}
                    onChange={() => toggle(metricKeys, metric.key, setMetricKeys)}
                    type="checkbox"
                  />
                  <span>{metric.label}</span>
                </label>
              ))}
            </div>
          )}
          <label className="tsa-check">
            <input checked={includeTable} onChange={(e) => setIncludeTable(e.target.checked)} type="checkbox" />
            <span>
              <strong>Tabel data responden</strong>
            </span>
          </label>
          {includeTable && (
            <div className="tsa-indent tsa-columns">
              {groups.map((group) => (
                <div key={group}>
                  <p className="tsa-group">{group}</p>
                  <div className="tsa-check-grid">
                    {TRACER_COLUMNS.filter((column) => column.group === group).map((column) => (
                      <label className="tsa-check" key={column.key}>
                        <input
                          checked={columns.has(column.key)}
                          onChange={() => toggle(columns, column.key, setColumns)}
                          type="checkbox"
                        />
                        <span>{column.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        {contact && (
          <p className="aa-notice" style={{ cursor: "default" }}>
            PDF akan memuat kontak pribadi alumni (email / nomor HP). Simpan dan bagikan seperlunya.
          </p>
        )}
        {tooMany && (
          <p className="aa-error" role="alert">
            Maksimal {EXPORT_MAX_IDS} data per PDF. Kurangi pilihan atau unduh per tahun / program studi.
          </p>
        )}
        {(nothingSelected || tableEmpty) && !tooMany && (
          <p className="aa-error" role="alert">
            {tableEmpty ? "Pilih minimal satu kolom untuk tabel." : "Pilih minimal satu bagian laporan."}
          </p>
        )}
        {error && (
          <p className="aa-error" role="alert">
            {error}
          </p>
        )}

        <div className="aa-modal-actions">
          <button className="aa-btn" disabled={busy} onClick={onClose} type="button">
            Batal
          </button>
          <button className="aa-btn aa-btn-primary" disabled={!canDownload} type="submit">
            {busy ? "Menyiapkan PDF..." : "Unduh PDF"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------- Halaman ----------

export function TracerAdmin() {
  // Naik setiap ada data dihapus: memuat ulang daftar, filter, dan grafik.
  const [refresh, setRefresh] = useState(0);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState<number | "">("");
  const [program, setProgram] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);
  const [selectingAll, setSelectingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useDebouncedValue(search.trim(), 400);
  useEffect(() => setPage(1), [query, year, program]);

  const filters = useApi(`tracer-admin-filters:${refresh}`, tracerAdminApi.filters);
  const yearRows = Array.isArray(filters.data?.years) ? filters.data.years : [];
  const programs = Array.isArray(filters.data?.programs) ? filters.data.programs : [];
  const totalAll = yearRows.reduce((sum, row) => sum + (Number.isFinite(row?.total) ? row.total : 0), 0);

  const list = useApi(`tracer-admin:${page}:${year}:${program}:${query}:${refresh}`, () =>
    tracerAdminApi.list({ page, limit: PAGE_LIMIT, year, program, q: query }),
  );
  const items = Array.isArray(list.data?.items) ? list.data.items : [];
  const pagination = list.data?.pagination;

  const pageAllSelected = items.length > 0 && items.every((row) => selected.has(row?.id));
  const pageSomeSelected = items.some((row) => selected.has(row?.id));
  const headCheckbox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (headCheckbox.current) headCheckbox.current.indeterminate = pageSomeSelected && !pageAllSelected;
  }, [pageSomeSelected, pageAllSelected]);

  const hasFilter = search !== "" || year !== "" || program !== "";

  function togglePage(checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const row of items) {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }

  function toggleOne(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function selectAllMatching() {
    setSelectingAll(true);
    setActionError(null);
    try {
      const result = await tracerAdminApi.ids({ year, program, q: query });
      setSelected((current) => new Set([...current, ...result.ids]));
      if (result.capped) setNotice(`Hanya ${result.total.toLocaleString("id-ID")} data pertama yang dipilih (batas pilihan massal).`);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setSelectingAll(false);
    }
  }

  async function remove(row: TracerSubmission) {
    if (
      !window.confirm(
        `Hapus kiriman ${row.fullName} (NIM ${row.nim})? Data diri dan jawabannya akan hilang permanen, dan NIM ini bisa mengisi ulang. Tindakan ini tidak bisa dibatalkan.`,
      )
    )
      return;
    setActionError(null);
    try {
      await tracerAdminApi.remove(row.id);
      setSelected((current) => {
        const next = new Set(current);
        next.delete(row.id);
        return next;
      });
      // Jika yang dihapus adalah satu-satunya item di halaman terakhir, mundur satu halaman.
      if (items.length === 1 && page > 1) setPage(page - 1);
      setNotice("Data kiriman dihapus.");
      setRefresh((n) => n + 1);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  const badFilters = !filters.loading && (
    !Array.isArray(filters.data?.years) || !Array.isArray(filters.data?.programs) ||
    yearRows.some(row => !Number.isInteger(row?.year) || !Number.isFinite(row.total)) ||
    programs.some(name => typeof name !== "string")
  );
  const badList = !list.loading && (
    !Array.isArray(list.data?.items) || !pagination ||
    ![pagination.page, pagination.total, pagination.totalPages].every(Number.isInteger) ||
    items.some(row => !row || typeof row.id !== "string" ||
      ![row.fullName, row.nim, row.email, row.studyProgram, row.submittedAt].every(value => typeof value === "string") ||
      !Number.isFinite(Date.parse(row.submittedAt)) ||
      ![row.graduationYear, row.surveyYear].every(Number.isFinite) ||
      ![row.f8, row.f14, row.f502, row.f505].every(value => value === null || Number.isFinite(value)))
  );
  if (badFilters || badList || filters.error || list.error) {
    return <LoadError retry={() => setRefresh(value => value + 1)} />;
  }
  if (filters.loading || list.loading) return <p role="status">Memuat data alumni...</p>;

  return (
    <section className="aa-page" data-module="tracer">
      <header className="aa-header">
        <div>
          <h1 className="aa-title">Tracer Study</h1>
          <p className="aa-subtitle">
            Jawaban alumni muncul di sini setelah mereka mengisi formulir di website. Pilih jawaban yang ingin diunduh sebagai PDF.
          </p>
        </div>
        <div className="tsa-actions-row">
          <button
            className="aa-btn aa-btn-primary"
            disabled={selected.size === 0}
            onClick={() => setExporting(true)}
            type="button"
          >
            Unduh PDF{selected.size > 0 ? ` (${selected.size.toLocaleString("id-ID")})` : ""}
          </button>
        </div>
      </header>

      {notice && (
        <p aria-live="polite" className="aa-notice" onClick={() => setNotice(null)} role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="aa-error" role="alert">
          {actionError}
        </p>
      )}


      <nav className="ul-switch" aria-label="Bagian tracer study"><a href="#ul-responses">Kiriman alumni</a><a href="#ul-charts">Grafik survei</a></nav>
      <div className="tsa-panel" id="ul-responses">
        <div className="tsa-section-head">
          <h2 className="tsa-section-title">Data kiriman alumni</h2>
          <small className="tsa-muted">
            {filters.data ? `${totalAll.toLocaleString("id-ID")} kiriman, ${yearRows.length} tahun survei` : ""}
          </small>
        </div>

        <div className="tsa-filters">
          <input
            aria-label="Cari nama atau NIM"
            maxLength={80}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau NIM…"
            type="search"
            value={search}
          />
          <select
            aria-label="Filter tahun survei"
            onChange={(e) => setYear(e.target.value === "" ? "" : Number(e.target.value))}
            value={year}
          >
            <option value="">Semua tahun</option>
            {yearRows.map((row) => (
              <option key={row.year} value={row.year}>
                {row.year} ({row.total})
              </option>
            ))}
          </select>
          <select aria-label="Filter program studi" onChange={(e) => setProgram(e.target.value)} value={program}>
            <option value="">Semua program studi</option>
            {programs.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button
            className="aa-btn"
            disabled={!hasFilter}
            onClick={() => {
              setSearch("");
              setYear("");
              setProgram("");
            }}
            type="button"
          >
            Reset filter
          </button>
        </div>

        <div className="tsa-selection" aria-live="polite">
          <span>
            <strong>{selected.size.toLocaleString("id-ID")}</strong> data dipilih
          </span>
          <div className="tsa-actions-row">
            <button
              className="aa-btn aa-btn-sm"
              disabled={selectingAll || !pagination || pagination.total === 0}
              onClick={selectAllMatching}
              type="button"
            >
              {selectingAll
                ? "Memilih..."
                : `Pilih semua hasil${hasFilter ? " filter" : ""}${pagination ? ` (${pagination.total.toLocaleString("id-ID")})` : ""}`}
            </button>
            <button className="aa-btn aa-btn-sm" disabled={selected.size === 0} onClick={() => setSelected(new Set())} type="button">
              Kosongkan pilihan
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <EmptyState filtered={hasFilter} detail="Jawaban akan muncul setelah alumni mengisi formulir." href="/alumni/tracer-study" label="Buka formulir alumni" />
        ) : (
          <Register title="Respons alumni">
            <div className="aa-table-wrap">
            <table className="aa-table tsa-table">
              <thead>
                <tr>
                  <th className="tsa-check-col">
                    <input
                      aria-label="Pilih semua data di halaman ini"
                      checked={pageAllSelected}
                      onChange={(e) => togglePage(e.target.checked)}
                      ref={headCheckbox}
                      type="checkbox"
                    />
                  </th>
                  <th>Alumni</th>
                  <th>Program studi</th>
                  <th>Lulus</th>
                  <th>Survei</th>
                  <th>F8 · Status alumni</th>
                  <th>F14</th>
                  <th className="tsa-num">F502 (bln)</th>
                  <th className="tsa-num">F505 (take home pay)</th>
                  <th>Diisi pada</th>
                  <th aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr className={selected.has(row?.id) ? "is-selected" : undefined} key={row.id}>
                    <td className="tsa-check-col">
                      <input
                        aria-label={`Pilih ${row.fullName}`}
                        checked={selected.has(row?.id)}
                        onChange={() => toggleOne(row.id)}
                        type="checkbox"
                      />
                    </td>
                    <td>
                      <strong>{row.fullName}</strong>
                      <small>
                        {row.nim} · {row.email}
                        {row.phone ? ` · ${row.phone}` : ""}
                      </small>
                    </td>
                    <td>{row.studyProgram}</td>
                    <td>{row.graduationYear}</td>
                    <td>{row.surveyYear}</td>
                    <td>{row.f8 === null ? "—" : `${row.f8} · ${F8_LABELS[row.f8] ?? "Kode tidak dikenal"}`}</td>
                    <td>{row.f14 ?? "—"}</td>
                    <td className="tsa-num">{formatNumber(row.f502)}</td>
                    <td className="tsa-num">{row.f505 === null ? "—" : rupiah.format(row.f505)}</td>
                    <td className="tsa-nowrap">{formatDateTime(row.submittedAt)}</td>
                    <td className="aa-actions">
                      <button className="aa-btn aa-btn-sm aa-btn-danger" onClick={() => remove(row)} type="button">
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </Register>
        )}

        {pagination && pagination.totalPages > 1 && (
          <nav aria-label="Halaman" className="aa-pagination">
            <button className="aa-btn aa-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)} type="button">
              Sebelumnya
            </button>
            <span>
              Halaman {pagination.page} dari {pagination.totalPages} · {pagination.total.toLocaleString("id-ID")} data
            </span>
            <button className="aa-btn aa-btn-sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)} type="button">
              Berikutnya
            </button>
          </nav>
        )}
      </div>

      {/* Statistik seluruh data: komponen yang sama dengan halaman publik. */}
      <details className="tsa-manage" id="ul-charts" open>
        <summary>
          Statistik seluruh data
          <small className="tsa-muted"> · dihitung dari data yang diisi alumni lewat form</small>
        </summary>
        <div className="tsa-charts">
          <TracerStudy key={refresh} source={chartSource} />
        </div>
      </details>

      {exporting && (
        <ExportDialog
          ids={[...selected]}
          onClose={() => setExporting(false)}
          onDone={(message) => {
            setExporting(false);
            setNotice(message);
          }}
        />
      )}
    </section>
  );
}
