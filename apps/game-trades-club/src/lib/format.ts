import {
  CONDITION_LABELS,
  type GameSearchResult,
  type ListingCondition,
  type Shop,
} from "@omnium/schemas";

export { formatPrice } from "@omnium/schemas";

/** Parses a whole-dollar input into cents, or null when invalid. */
export function dollarsToCents(input: string): number | null {
  const trimmed = input.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) * 100 : null;
}

/** Returns the error message for an Error object, otherwise returns the fallback. */
export const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

/** Formats a city, state, and zip code into a single string. */
export function formatCityStateZip(city: string, state: string | null, zip: string | null): string {
  const stateZip = [state, zip].filter(Boolean).join(" ");
  return stateZip ? `${city}, ${stateZip}` : city;
}

/** Returns the label for a listing condition. */
export function formatCondition(condition: string): string {
  return CONDITION_LABELS[condition as ListingCondition] ?? condition;
}

/** Formats a game search result for display in the dropdown. */
export function formatGameLabel(game: GameSearchResult): string {
  return `${game.name} (${game.year ?? "Unknown"})`;
}

/** Formats a date string into a "Month Year" format. */
export function formatMemberSince(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** Formats a shop option label for the select component. */
export function formatShopOptionLabel(shop: Pick<Shop, "name" | "city" | "state">): string {
  const location = [shop.city, shop.state].filter(Boolean).join(", ");
  return `${shop.name} — ${location}`;
}

/** Formats a date string as a short day, e.g. "Dec 31". */
export function formatDay(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Formats a date string as a time, e.g. "2:18 PM". */
export function formatTime(value: string): string {
  return new Date(value).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Formats a date string as a short day and time, e.g. "Dec 24, 2:18 PM". */
export function formatDayTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** First word of a member's name, or null when there is no name. */
export function firstName(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}
