import type { Shop } from "@omnium/schemas";
import { useShops } from "@omnium/query";
import { Eyebrow } from "../../components/ui";

/** Most pins drawn on the map preview. */
const MAX_PINS = 5;
/** Most shops named under the map. */
const MAX_LISTED = 3;

/** Pin tips stay inside these bounds (percent of the map box) so pins are not clipped. */
const X_RANGE = [10, 90] as const;
const Y_RANGE = [40, 85] as const;

const LINK =
  "font-bold text-ink underline decoration-2 underline-offset-[3px] hover:text-flame-strong";

type ShopSummary = Pick<Shop, "$id" | "name" | "city" | "state" | "latitude" | "longitude">;
export type MapPin = { id: string; x: number; y: number };

const scale = (value: number, min: number, max: number, [from, to]: readonly [number, number]) =>
  max === min ? (from + to) / 2 : from + ((value - min) / (max - min)) * (to - from);

/**
 * Places up to {@link MAX_PINS} shops in the map box by normalizing their coordinates: x and y
 * are percentages for each pin's tip. Shops without coordinates are skipped; a lone shop (or
 * shops at one spot) lands in the middle.
 */
export function mapPins(shops: readonly ShopSummary[]): MapPin[] {
  const located = shops
    .filter(
      (shop): shop is ShopSummary & { latitude: number; longitude: number } =>
        shop.latitude !== null && shop.longitude !== null,
    )
    .slice(0, MAX_PINS);
  if (located.length === 0) return [];
  const lats = located.map((shop) => shop.latitude);
  const lngs = located.map((shop) => shop.longitude);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  return located.map((shop) => ({
    id: shop.$id,
    x: scale(shop.longitude, minLng, maxLng, X_RANGE),
    // North is up: the highest latitude gets the smallest y.
    y: scale(maxLat + minLat - shop.latitude, minLat, maxLat, Y_RANGE),
  }));
}

const place = (shop: Pick<Shop, "city" | "state">) =>
  [shop.city.trim(), shop.state?.trim()].filter(Boolean).join(", ");

/** Surface card about pickup shops: a stylized map, shop names and a link to the shop map. */
export function PickupShopsCard() {
  const { data: shops, isPending } = useShops();
  const pins = mapPins(shops ?? []);
  const listed = (shops ?? []).slice(0, MAX_LISTED);

  return (
    <div class="flex flex-col gap-[18px] rounded-[18px] border-2 border-ink bg-surface p-6 text-ink shadow-hard-lg sm:p-10">
      <Eyebrow>Pickup shops</Eyebrow>
      <h2 class="font-display text-3xl leading-[1.05] font-extrabold sm:text-[38px]">
        Hand-offs happen at your local game store.
      </h2>

      <div
        aria-hidden="true"
        class="map-grid relative h-[170px] overflow-hidden rounded-xl border-2 border-ink"
      >
        {pins.map((pin) => (
          <Pin key={pin.id} pin={pin} size={pins.length > 1 ? 36 : 48} />
        ))}
      </div>

      {isPending ? (
        <p role="status" class="py-2.5 text-[15px] text-ink-muted">
          Loading shops…
        </p>
      ) : listed.length === 0 ? (
        <p class="font-display text-[22px] font-bold">No pickup shops yet.</p>
      ) : (
        <div class="flex flex-wrap items-center justify-between gap-3.5">
          {listed.length === 1 ? (
            <div>
              <p class="font-display text-[22px] font-bold">{listed[0]!.name}</p>
              {place(listed[0]!) && (
                <p class="mt-0.5 text-[15px] text-ink-muted">{place(listed[0]!)}</p>
              )}
            </div>
          ) : (
            <ul aria-label="Pickup shops" class="flex flex-col gap-1.5">
              {listed.map((shop) => (
                <li key={shop.$id}>
                  <span class="font-display text-lg font-bold">{shop.name}</span>
                  {place(shop) && (
                    <span class="ml-2 text-[15px] text-ink-muted">{place(shop)}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <a href="/shops" class={`${LINK} py-2.5`}>
            See all shops on the map
          </a>
        </div>
      )}

      {/* There is no shop sign-up flow yet, so this goes to the shop map. */}
      <p class="border-t-2 border-line pt-[18px] text-base leading-normal">
        Run a game store?{" "}
        <a href="/shops" class={LINK}>
          Become a pickup spot
        </a>{" "}
        and bring traders through your door.
      </p>
    </div>
  );
}

/** Sun map pin: a teardrop with its tip at the pin's point. */
function Pin({ pin, size }: { pin: MapPin; size: number }) {
  // Rotated -45°, the square's corner (the tip) sits size/√2 below its center.
  const tip = size / Math.SQRT2;
  return (
    <span
      class="absolute grid -rotate-45 place-items-center rounded-[50%_50%_50%_0] border-2 border-ink bg-sun shadow-hard-sm"
      style={{
        width: `${size}px`,
        height: `${size}px`,
        left: `calc(${pin.x}% - ${size / 2}px)`,
        top: `calc(${pin.y}% - ${tip + size / 2}px)`,
      }}
    >
      <span class="size-[37%] rounded-full bg-ink" />
    </span>
  );
}
