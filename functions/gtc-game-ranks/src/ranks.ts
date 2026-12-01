/** Parsing for the BoardGameGeek ranks CSV export. Port of the legacy scripts/gameRanks.ts. */
import {
  RANKS_CSV_COLUMNS,
  ranksCsvHeaderSchema,
  ranksCsvRowSchema,
  type RanksCsvColumn,
} from "@omnium/schemas";

export { RANKS_CSV_COLUMNS };
export const RANKS_CSV_HEADER = RANKS_CSV_COLUMNS.join(",");
export const BATCH_SIZE = 50;
/** How many row errors a failed validation reports. */
export const MAX_REPORTED_ERRORS = 5;

export type RankedGame = {
  id: string;
  name: string;
  year: number | null;
  isExpansion: boolean;
  rating: number | null;
  adjustedRating: number | null;
};

/** Thrown when the CSV does not validate; the message lists the first few errors with line numbers. */
export class RanksCsvError extends Error {
  readonly errors: string[];
  constructor(errors: string[]) {
    super(errors.join("\n"));
    this.errors = errors;
    this.name = "RanksCsvError";
  }
}

export type CsvRecord = { line: number; cells: string[] };

/** RFC 4180 CSV records with the 1-based line each record starts on. */
export function parseCsvRecords(text: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else {
        if (char === "\n") line++;
        field += char;
      }
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      records.push({ line: rowLine, cells: row });
      row = [];
      field = "";
      line++;
      rowLine = line;
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    records.push({ line: rowLine, cells: row });
  }
  return records;
}

/** RFC 4180 CSV: quoted fields may contain commas, newlines and doubled quotes. */
export function parseCsv(text: string): string[][] {
  return parseCsvRecords(text).map((record) => record.cells);
}

export function validateRanksCsvHeader(csvText: string): void {
  const firstLine =
    csvText
      .split(/\r?\n/, 1)[0]
      ?.replace(/^\uFEFF/, "")
      .trimEnd() ?? "";
  if (!ranksCsvHeaderSchema.safeParse(firstLine.split(",")).success) {
    throw new RanksCsvError([
      "Line 1: header does not match the expected BoardGameGeek export format.",
    ]);
  }
}

/** Validates the whole file before returning any game; throws RanksCsvError on the first errors. */
export function parseGameRanksCsv(csvText: string): RankedGame[] {
  validateRanksCsvHeader(csvText);
  const errors: string[] = [];
  const games: RankedGame[] = [];
  for (const { line, cells } of parseCsvRecords(csvText.replace(/^\uFEFF/, "")).slice(1)) {
    if (!cells.some((cell) => cell !== "")) continue;
    const get = (column: RanksCsvColumn) => cells[RANKS_CSV_COLUMNS.indexOf(column)] ?? "";
    const result = ranksCsvRowSchema.safeParse({
      id: get("id"),
      name: get("name"),
      yearpublished: get("yearpublished"),
      average: get("average"),
      bayesaverage: get("bayesaverage"),
      is_expansion: get("is_expansion"),
    });
    if (!result.success) {
      if (errors.length < MAX_REPORTED_ERRORS) {
        errors.push(`Line ${line}: ${result.error.issues[0]?.message ?? "invalid row"}`);
      }
      continue;
    }
    const row = result.data;
    games.push({
      id: row.id,
      name: row.name,
      year: row.yearpublished,
      isExpansion: row.is_expansion === "1",
      rating: row.average,
      adjustedRating: row.bayesaverage,
    });
  }
  if (errors.length > 0) throw new RanksCsvError(errors);
  return games;
}
