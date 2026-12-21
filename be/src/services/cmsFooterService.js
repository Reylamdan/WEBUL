// Logika bisnis footer website (khusus admin utama untuk menulis; publik hanya membaca).
// Satu baris (id = 1). Tidak ada baris = frontend memakai footer bawaan di kodenya.
const supabase = require("../config/supabase");
const AppError = require("../utils/AppError");
const { throwDbError } = require("../utils/dbError");

const FOOTER_ID = 1;
const COLUMNS = "id, config, updated_by, created_at, updated_at";

const conflict = () =>
  new AppError(
    "Footer sudah diubah admin lain. Muat ulang halaman untuk melihat versi terbaru, lalu ulangi perubahan Anda.",
    409,
    "FOOTER_CONFLICT"
  );

const readRow = async (context) => {
  const { data, error } = await supabase.from("cms_footer_settings").select(COLUMNS).eq("id", FOOTER_ID).maybeSingle();
  if (error) throwDbError(context, error);
  return data || null;
};

const serializeAdmin = (row) => ({
  // null = belum pernah disimpan (website memakai footer bawaan)
  config: row ? row.config : null,
  updatedAt: row ? row.updated_at : null,
});

const getForAdmin = async () => serializeAdmin(await readRow("cms_footer_settings: baca (admin)"));

// Menyimpan seluruh konfigurasi. Bila sudah pernah disimpan, `updatedAt` harus sama dengan yang tersimpan
// (optimistic concurrency), sehingga dua admin tidak saling menimpa tanpa sadar.
const save = async ({ config, updatedAt }, adminId) => {
  const existing = await readRow("cms_footer_settings: baca sebelum simpan");
  const now = new Date().toISOString();

  if (!existing) {
    const { data, error } = await supabase
      .from("cms_footer_settings")
      .insert({ id: FOOTER_ID, config, created_by: adminId, updated_by: adminId, created_at: now, updated_at: now })
      .select(COLUMNS)
      .single();
    if (error) {
      if (error.code === "23505") throw conflict(); // admin lain menyimpan pertama kali bersamaan
      throwDbError("cms_footer_settings: simpan pertama", error);
    }
    return serializeAdmin(data);
  }

  if (!updatedAt || updatedAt !== existing.updated_at) throw conflict();

  const { data, error } = await supabase
    .from("cms_footer_settings")
    .update({ config, updated_by: adminId, updated_at: now })
    .eq("id", FOOTER_ID)
    .eq("updated_at", updatedAt)
    .select(COLUMNS);
  if (error) throwDbError("cms_footer_settings: simpan", error);
  if (!data || data.length === 0) throw conflict();
  return serializeAdmin(data[0]);
};

// Mengembalikan footer ke bawaan (menghapus baris).
const reset = async () => {
  const { error } = await supabase.from("cms_footer_settings").delete().eq("id", FOOTER_ID);
  if (error) throwDbError("cms_footer_settings: reset", error);
  return serializeAdmin(null);
};

// Publik: hanya konfigurasi yang sudah divalidasi; tidak ada data admin.
const getPublic = async () => {
  const row = await readRow("cms_footer_settings: baca (publik)");
  return { configured: Boolean(row), config: row ? row.config : null };
};

module.exports = { getForAdmin, save, reset, getPublic };
