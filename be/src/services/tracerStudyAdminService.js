const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");
const { toNumber, buildTracerStudySummary } = require("../utils/tracerStudyAggregator");

// Admin Tracer Study HANYA membaca data yang dikirim alumni lewat form di halaman user.
// Sumber data: tracer_study_alumni (data diri) + tracer_study_responses (jawaban, lewat response_id).
const ALUMNI = "tracer_study_alumni";
const RESPONSES = "tracer_study_responses";
const ALUMNI_COLUMNS =
  "id, survey_year, full_name, nim, study_program, graduation_year, email, phone, response_id, submission_channel, created_at";

const PAGE_SIZE = 1000; // batas default PostgREST per request
const MAX_PAGES = 50;
const IN_CHUNK = 100; // id masuk ke URL (filter in), jadi dibatasi
const MAX_IDS_RESULT = 2000; // batas "pilih semua hasil filter"
const RANGE_NOT_SATISFIABLE = "PGRST103";

const notFound = () => new AppError("Data kiriman alumni tidak ditemukan", 404, "SUBMISSION_NOT_FOUND");

const chunk = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

// Kata kunci pencarian dipakai di dalam filter .or(...) PostgREST, jadi karakter yang bermakna
// bagi sintaks filter (koma, kurung, wildcard, titik dua) dibuang.
const cleanSearch = (q) => (q ? q.replace(/[,()%_\\*:]/g, " ").replace(/\s+/g, " ").trim() : "");

const applyFilters = (query, { year, program, q }) => {
  let filtered = query;
  if (year !== undefined) filtered = filtered.eq("survey_year", year);
  if (program !== undefined) filtered = filtered.eq("study_program", program);
  const search = cleanSearch(q);
  if (search) filtered = filtered.or(`full_name.ilike.%${search}%,nim.ilike.%${search}%`);
  return filtered;
};

// Ambil jawaban untuk sekumpulan baris alumni, dikembalikan sebagai Map(response_id -> answers).
const fetchAnswers = async (alumniRows, context) => {
  const responseIds = [...new Set(alumniRows.map((row) => row.response_id).filter(Boolean))];
  const answersById = new Map();
  for (const part of chunk(responseIds, IN_CHUNK)) {
    const { data, error } = await supabase.from(RESPONSES).select("id, answers").in("id", part);
    if (error) throwDbError(context, error);
    for (const row of data) answersById.set(String(row.id), row.answers && typeof row.answers === "object" ? row.answers : {});
  }
  return answersById;
};

const serializeSubmission = (row, answers = {}) => ({
  id: row.id,
  surveyYear: row.survey_year,
  fullName: row.full_name,
  nim: row.nim,
  studyProgram: row.study_program,
  graduationYear: row.graduation_year,
  email: row.email,
  phone: row.phone ?? null,
  channel: row.submission_channel,
  submittedAt: row.created_at,
  f8: toNumber(answers.f8),
  f14: toNumber(answers.f14),
  f502: toNumber(answers.f502),
  f505: toNumber(answers.f505),
});

const withAnswers = async (alumniRows, context) => {
  const answersById = await fetchAnswers(alumniRows, context);
  return alumniRows.map((row) => serializeSubmission(row, answersById.get(String(row.response_id)) ?? {}));
};

// ---------------------------------------------------------------------
// Pilihan filter (tahun survei & program studi) dari data kiriman alumni
// ---------------------------------------------------------------------
const listFilters = async () => {
  const years = new Map();
  const programs = new Set();

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await supabase
      .from(ALUMNI)
      .select("survey_year, study_program")
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error && error.code === RANGE_NOT_SATISFIABLE) break;
    if (error) throwDbError("tracer study admin: filter", error);

    for (const row of data) {
      years.set(row.survey_year, (years.get(row.survey_year) ?? 0) + 1);
      if (row.study_program) programs.add(row.study_program);
    }
    if (data.length < PAGE_SIZE) break;
  }

  return {
    years: [...years.entries()].map(([year, total]) => ({ year, total })).sort((a, b) => b.year - a.year),
    programs: [...programs].sort((a, b) => a.localeCompare(b, "id")),
  };
};

// ---------------------------------------------------------------------
// Daftar kiriman alumni (data diri + jawaban), terbaru di atas
// ---------------------------------------------------------------------
const listSubmissions = async ({ page, limit, year, program, q }) => {
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const filters = { year, program, q };

  let { data, count, error } = await applyFilters(supabase.from(ALUMNI).select(ALUMNI_COLUMNS, { count: "exact" }), filters)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  // Halaman di luar jumlah data bukan kesalahan: kembalikan daftar kosong dengan total yang benar.
  if (error && error.code === RANGE_NOT_SATISFIABLE) {
    const counted = await applyFilters(supabase.from(ALUMNI).select("id", { count: "exact", head: true }), filters);
    if (counted.error) throwDbError("tracer study admin: hitung total", counted.error);
    data = [];
    count = counted.count ?? 0;
    error = null;
  }
  if (error) throwDbError("tracer study admin: daftar kiriman", error);

  const total = count ?? 0;
  return {
    items: await withAnswers(data, "tracer study admin: jawaban kiriman"),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

// ---------------------------------------------------------------------
// Semua id yang cocok dengan filter (untuk tombol "pilih semua hasil filter")
// ---------------------------------------------------------------------
const listSubmissionIds = async ({ year, program, q }) => {
  const ids = [];
  let capped = false;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await applyFilters(supabase.from(ALUMNI).select("id"), { year, program, q })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (error && error.code === RANGE_NOT_SATISFIABLE) break;
    if (error) throwDbError("tracer study admin: daftar id", error);

    ids.push(...data.map((row) => row.id));
    if (ids.length >= MAX_IDS_RESULT) {
      capped = ids.length > MAX_IDS_RESULT;
      ids.length = Math.min(ids.length, MAX_IDS_RESULT);
      break;
    }
    if (data.length < PAGE_SIZE) break;
  }

  return { ids, total: ids.length, capped };
};

// ---------------------------------------------------------------------
// Statistik HANYA dari kiriman alumni (form di halaman user); data lama tanpa data diri tidak dihitung
// ---------------------------------------------------------------------
const getSummary = async ({ year, program }) => {
  const alumniRows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await applyFilters(supabase.from(ALUMNI).select("id, response_id"), { year, program })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error && error.code === RANGE_NOT_SATISFIABLE) break;
    if (error) throwDbError("tracer study admin: statistik", error);
    alumniRows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  const answersById = await fetchAnswers(alumniRows, "tracer study admin: statistik jawaban");
  const rows = alumniRows
    .filter((row) => answersById.has(String(row.response_id)))
    .map((row) => ({ answers: answersById.get(String(row.response_id)) }));
  const summary = buildTracerStudySummary(rows);

  return {
    filters: { year: year ?? null, program: program ?? null },
    totalRespondents: summary.totalRespondents,
    metrics: summary.metrics,
  };
};

// ---------------------------------------------------------------------
// Data untuk PDF: kiriman terpilih + statistik yang dihitung dari kiriman tersebut
// ---------------------------------------------------------------------
const exportSubmissions = async ({ ids }) => {
  const uniqueIds = [...new Set(ids)];
  const rows = [];
  for (const part of chunk(uniqueIds, IN_CHUNK)) {
    const { data, error } = await supabase.from(ALUMNI).select(ALUMNI_COLUMNS).in("id", part);
    if (error) throwDbError("tracer study admin: ekspor", error);
    rows.push(...data);
  }
  if (rows.length === 0) throw notFound();

  rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const answersById = await fetchAnswers(rows, "tracer study admin: ekspor jawaban");
  const items = rows.map((row) => serializeSubmission(row, answersById.get(String(row.response_id)) ?? {}));
  const summary = buildTracerStudySummary(
    rows.map((row) => ({ answers: answersById.get(String(row.response_id)) ?? {} }))
  );

  const years = [...new Set(items.map((item) => item.surveyYear))].sort((a, b) => a - b);
  const programs = [...new Set(items.map((item) => item.studyProgram).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "id")
  );

  return {
    generatedAt: new Date().toISOString(),
    total: items.length,
    years,
    programs,
    items,
    summary: { totalRespondents: summary.totalRespondents, metrics: summary.metrics },
  };
};

// ---------------------------------------------------------------------
// Hapus satu kiriman (mis. data ganda/spam): data diri dan jawabannya ikut terhapus
// ---------------------------------------------------------------------
const deleteSubmission = async (id) => {
  const { data: row, error: readError } = await supabase.from(ALUMNI).select("id, response_id").eq("id", id).maybeSingle();
  if (readError) throwDbError("tracer study admin: ambil untuk hapus", readError);
  if (!row) throw notFound();

  // Jawaban dihapus dulu; jika gagal, data diri tetap ada sehingga tidak ada jawaban tanpa pemilik.
  if (row.response_id) {
    const { error } = await supabase.from(RESPONSES).delete().eq("id", row.response_id);
    if (error) throwDbError("tracer study admin: hapus jawaban", error);
  }
  const { error } = await supabase.from(ALUMNI).delete().eq("id", id);
  if (error) throwDbError("tracer study admin: hapus data diri", error);
};

module.exports = { getSummary, listFilters, listSubmissions, listSubmissionIds, exportSubmissions, deleteSubmission };
