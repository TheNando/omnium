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
