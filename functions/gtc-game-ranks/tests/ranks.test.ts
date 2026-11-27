import { expect, test } from "vite-plus/test";
import {
  RANKS_CSV_HEADER,
  parseCsv,
  parseGameRanksCsv,
  validateRanksCsvHeader,
} from "../src/ranks.ts";
import { toGameRow } from "../src/load.ts";

const csv = `${RANKS_CSV_HEADER}
224517,"Brass: Birmingham",2018,1,8.39347,8.56331,58846,0,,,,,,1,,
42,"Say ""Hi"", Friend",,5,,7.5,10,1,,,,,,,,
`;

test("validates the header", () => {
  expect(() => validateRanksCsvHeader("id,name\n1,x")).toThrow();
  expect(() => validateRanksCsvHeader(csv)).not.toThrow();
});

test("parses quoted fields", () => {
  expect(parseCsv('a,"b,""c"""\r\n1,2')).toEqual([
    ["a", 'b,"c"'],
    ["1", "2"],
  ]);
});

test("parses games", () => {
  expect(parseGameRanksCsv(csv)).toEqual([
    {
      id: "224517",
      name: "Brass: Birmingham",
      year: 2018,
      isExpansion: false,
      rating: 8.56331,
      adjustedRating: 8.39347,
    },
    {
      id: "42",
      name: 'Say "Hi", Friend',
      year: null,
      isExpansion: true,
      rating: 7.5,
      adjustedRating: null,
    },
  ]);
});

test("rejects bad ids", () => {
  expect(() => parseGameRanksCsv(`${RANKS_CSV_HEADER}\nabc,x,,,,,,0,,,,,,,,`)).toThrow(
    "Invalid game ID",
  );
});

test("upsert rows never clear known ratings", () => {
  expect(
    toGameRow({
      id: "1",
      name: "x",
      year: null,
      isExpansion: false,
      rating: null,
      adjustedRating: 2,
    }),
  ).toEqual({
    $id: "1",
    name: "x",
    year: null,
    isExpansion: false,
    adjustedRating: 2,
  });
});
