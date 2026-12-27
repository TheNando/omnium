import { cx } from "./ui";

/** A pin's tip, as percentages of the map box. */
export type MapPin = { id: string; x: number; y: number };

/** Stylized street map with sun pins. Decorative: name the places in text next to it. */
export function PinMap({ pins, class: className }: { pins: readonly MapPin[]; class?: string }) {
  return (
    <div
      aria-hidden="true"
      class={cx("map-grid relative overflow-hidden rounded-xl border-2 border-ink", className)}
    >
      {pins.map((pin) => (
        <Pin key={pin.id} pin={pin} size={pins.length > 1 ? 36 : 48} />
      ))}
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
