import { type Shop } from "@omnium/schemas";

type ShopLocation = Pick<
  Shop,
  "name" | "address" | "city" | "state" | "zip" | "latitude" | "longitude"
>;

/** Builds a Google Maps URL for a shop. */
export function buildGoogleMapsUrl(shop: ShopLocation): string {
  if (shop.latitude !== null && shop.longitude !== null) {
    return `https://www.google.com/maps/search/?api=1&query=${shop.latitude},${shop.longitude}`;
  }
  const query = [shop.name, shop.address, shop.city, shop.state, shop.zip]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/**
 * The most common "City, ST" among the shops ("City" when a shop has no state), or null when no
 * shop has a city. Ties go to the place that reached the top count first.
 */
export function mostCommonPlace(shops: ReadonlyArray<Pick<Shop, "city" | "state">>): string | null {
  const counts = new Map<string, number>();
  let best: string | null = null;
  let bestCount = 0;
  for (const shop of shops) {
    const city = shop.city.trim();
    if (!city) continue;
    const state = shop.state?.trim();
    const place = state ? `${city}, ${state}` : city;
    const count = (counts.get(place) ?? 0) + 1;
    counts.set(place, count);
    if (count > bestCount) {
      best = place;
      bestCount = count;
    }
  }
  return best;
}
