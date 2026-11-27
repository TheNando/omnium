/** Parsing for the BoardGameGeek ranks CSV export. Port of the legacy scripts/gameRanks.ts. */

/** Ordered columns required by the BoardGameGeek ranks CSV export. */
export const RANKS_CSV_COLUMNS = [
  "id",
  "name",
  "yearpublished",
  "rank",
  "bayesaverage",
  "average",
  "usersrated",
  "is_expansion",
  "abstracts_rank",
  "cgs_rank",
  "childrensgames_rank",
  "familygames_rank",
  "partygames_rank",
  "strategygames_rank",
  "thematic_rank",
  "wargames_rank",
] as const;
export const RANKS_CSV_HEADER = RANKS_CSV_COLUMNS.join(",");
export const BATCH_SIZE = 50;

export type RankedGame = {
  id: string;
  name: string;
  year: number | null;
  isExpansion: boolean;
  rating: number | null;
  adjustedRating: number | null;
};

export function validateRanksCsvHeader(csvText: string): void {
  const firstLine = csvText
    .split(/\r?\n/, 1)[0]
    ?.replace(/^\uFEFF/, "")
    .trimEnd();
  if (firstLine !== RANKS_CSV_HEADER) {
    throw new Error("Ranks CSV header does not match the expected BoardGameGeek export format.");
  }
}

export function parseRating(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** RFC 4180 CSV: quoted fields may contain commas, newlines and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export function parseGameRanksCsv(csvText: string): RankedGame[] {
  validateRanksCsvHeader(csvText);
  return parseCsv(csvText)
    .slice(1)
    .filter((cells) => cells.some((cell) => cell !== ""))
    .map((cells) => {
      const get = (column: (typeof RANKS_CSV_COLUMNS)[number]) =>
        cells[RANKS_CSV_COLUMNS.indexOf(column)] ?? "";
      const id = get("id");
      if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) {
        throw new Error(`Invalid game ID: ${id}`);
      }
      const year = get("yearpublished") ? Number.parseInt(get("yearpublished"), 10) : null;
      return {
        id: String(Number(id)),
        name: get("name").trim(),
        year: Number.isFinite(year) ? year : null,
        isExpansion: get("is_expansion") === "1",
        rating: parseRating(get("average")),
        adjustedRating: parseRating(get("bayesaverage")),
      };
    });
}
