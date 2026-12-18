const HAND_OFF = "Every hand-off happens at a pickup shop.";

const games = (count: number) => `${count} ${count === 1 ? "game" : "games"}`;

/** The Browse band subtitle; pass `total: undefined` while the count is loading. */
export function browseSubtitle(total: number | undefined, place: string | null): string {
  if (total === undefined) return `Games for trade from your neighbors. ${HAND_OFF}`;
  const around = place ? ` around ${place}` : "";
  return `${games(total)} for trade${around}. ${HAND_OFF}`;
}

/** The result count above the grid: "All 14 games" or "3 of 14 games". */
export function resultCountText(
  shown: number,
  total: number | undefined,
  hasFilters: boolean,
): string {
  if (hasFilters && total === undefined) return games(shown);
  if (hasFilters && total !== undefined && shown < total) return `${shown} of ${games(total)}`;
  const all = total ?? shown;
  return all <= 1 ? games(all) : `All ${games(all)}`;
}
