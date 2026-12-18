/** A usable stat value: a positive finite number. BGG reports unknown counts as 0. */
const known = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/**
 * Formats a min/max pair: "2", "2–6", "2+" (only min) or "up to 4" (only max).
 * Returns null when neither value is known.
 */
function formatRange(
  min: number | null | undefined,
  max: number | null | undefined,
): string | null {
  const hasMin = known(min);
  const hasMax = known(max);
  if (hasMin && hasMax) return min === max ? `${min}` : `${min}–${max}`;
  if (hasMin) return `${min}+`;
  if (hasMax) return `up to ${max}`;
  return null;
}

/** Formats a player count, e.g. "2", "2–6", "2+", "up to 4"; null when unknown. */
export function formatPlayers(
  min: number | null | undefined,
  max: number | null | undefined,
): string | null {
  return formatRange(min, max);
}

/** Formats a playtime in minutes, e.g. "15 min", "20–60 min", "30+ min"; null when unknown. */
export function formatPlaytime(
  min: number | null | undefined,
  max: number | null | undefined,
): string | null {
  const range = formatRange(min, max);
  return range === null ? null : `${range} min`;
}

/**
 * Labels a BGG weight (1–5): under 2 is Light, under 3 Medium, otherwise Heavy.
 * BGG uses 0 for games nobody has rated, which is "Unrated"; null means no weight.
 */
export function weightLabel(weight: number | null | undefined): string | null {
  if (typeof weight !== "number" || !Number.isFinite(weight)) return null;
  if (weight <= 0) return "Unrated";
  if (weight < 2) return "Light";
  if (weight < 3) return "Medium";
  return "Heavy";
}
