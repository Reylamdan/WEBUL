const supabase = require("../config/supabase");
const { throwDbError } = require("../utils/dbError");

const SETTINGS_TABLE = "homepage_settings";

const readStored = async () => {
  const { data, error } = await supabase
    .from(SETTINGS_TABLE)
    .select("content, updated_at")
    .eq("id", "main")
    .maybeSingle();

  if (error) throwDbError(`${SETTINGS_TABLE}: ambil lpm extras`, error);
  return data;
};

const extractAllExtras = (storedRow) => {
  const raw = storedRow && storedRow.content && storedRow.content._lpmExtras;
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
};

const writeAllExtras = async (storedRow, allExtras) => {
  const next = { ...((storedRow && storedRow.content) || {}), _lpmExtras: allExtras };
  const { error } = await supabase
    .from(SETTINGS_TABLE)
    .upsert({ id: "main", content: next, updated_at: new Date().toISOString() });
  if (error) throwDbError(`${SETTINGS_TABLE}: simpan lpm extras`, error);
};

const getExtrasMap = async (moduleKey) => {
  const storedRow = await readStored();
  const all = extractAllExtras(storedRow);
  const map = all[moduleKey];
  return map && typeof map === "object" && !Array.isArray(map) ? map : {};
};

const getExtras = async (moduleKey, id) => {
  const map = await getExtrasMap(moduleKey);
  return map[id] || {};
};

const setExtras = async (moduleKey, id, patch) => {
  const storedRow = await readStored();
  const all = extractAllExtras(storedRow);
  const modMap = all[moduleKey] && typeof all[moduleKey] === "object" ? all[moduleKey] : {};
  const prev = modMap[id] && typeof modMap[id] === "object" ? modMap[id] : {};
  const nextItem = { ...prev, ...patch };
  const nextAll = {
    ...all,
    [moduleKey]: {
      ...modMap,
      [id]: nextItem,
    },
  };
  await writeAllExtras(storedRow, nextAll);
  return nextItem;
};

const deleteExtras = async (moduleKey, id) => {
  const storedRow = await readStored();
  const all = extractAllExtras(storedRow);
  const modMap = all[moduleKey] && typeof all[moduleKey] === "object" ? all[moduleKey] : {};
  const prev = modMap[id] || null;
  if (!prev) return null;

  const nextMod = { ...modMap };
  delete nextMod[id];
  await writeAllExtras(storedRow, { ...all, [moduleKey]: nextMod });
  return prev;
};

module.exports = {
  getExtrasMap,
  getExtras,
  setExtras,
  deleteExtras,
};
