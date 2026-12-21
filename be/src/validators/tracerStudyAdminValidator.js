const { z } = require("zod");
const { YEAR_MIN, YEAR_MAX, PROGRAM_MAX } = require("./tracerStudyValidator");

// Batas jumlah kiriman dalam satu PDF (juga menjaga ukuran respons API).
const EXPORT_MAX_IDS = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

const emptyToUndefined = (value) => (typeof value === "string" && value.trim() === "" ? undefined : value);

const yearQuery = z.preprocess(
  emptyToUndefined,
  z.coerce
    .number({ error: "year harus berupa angka" })
    .int("year harus berupa bilangan bulat")
    .min(YEAR_MIN, `year minimal ${YEAR_MIN}`)
    .max(YEAR_MAX, `year maksimal ${YEAR_MAX}`)
    .optional()
);

const textQuery = (name, max) =>
  z.preprocess(
    emptyToUndefined,
    z
      .string({ error: `${name} harus berupa teks` })
      .transform((value) => value.replace(CONTROL_CHARS, " ").trim())
      .pipe(z.string().max(max, `${name} maksimal ${max} karakter`))
      .transform((value) => value || undefined)
      .optional()
  );

const filterShape = {
  year: yearQuery,
  program: textQuery("program", PROGRAM_MAX),
  q: textQuery("q", 80),
};

const submissionIdParamsSchema = z.object({
  id: z.string().regex(UUID, "ID kiriman tidak valid"),
});

const listSubmissionsQuerySchema = z.object({
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "Halaman harus berupa angka" })
      .int("Halaman harus berupa bilangan bulat")
      .min(1, "Halaman minimal 1")
      .max(100000, "Halaman terlalu besar")
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "Limit harus berupa angka" })
      .int("Limit harus berupa bilangan bulat")
      .min(1, "Limit minimal 1")
      .max(100, "Maksimal 100 data per halaman")
      .default(20)
  ),
  ...filterShape,
});

const submissionIdsQuerySchema = z.object(filterShape);

const exportSubmissionsSchema = z.strictObject(
  {
    ids: z
      .array(z.string().regex(UUID, "ID kiriman tidak valid"), { error: "ids harus berupa daftar ID kiriman" })
      .min(1, "Pilih minimal 1 data")
      .max(EXPORT_MAX_IDS, `Maksimal ${EXPORT_MAX_IDS} data per PDF`),
  },
  {
    error: (issue) =>
      issue.code === "unrecognized_keys" ? `Field tidak dikenal: ${issue.keys.join(", ")}` : undefined,
  }
);

module.exports = {
  EXPORT_MAX_IDS,
  submissionIdParamsSchema,
  listSubmissionsQuerySchema,
  submissionIdsQuerySchema,
  exportSubmissionsSchema,
};
