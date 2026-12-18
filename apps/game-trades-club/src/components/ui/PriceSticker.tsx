import { cx } from "./cx";

export type PriceStickerProps = {
  /** Price text, e.g. "$5". */
  price: string;
  /** Diameter in px. Defaults to 60; the text is a third of it. */
  size?: number;
  /** Defaults to `sun`. Ink on flame is only AA for large text, so keep flame stickers 57px+. */
  color?: "sun" | "flame";
  /** Rotation in degrees. Defaults to -8. */
  rotate?: number;
  class?: string;
};

/** Round, tilted price sticker in the display font. */
export function PriceSticker({
  price,
  size = 60,
  color = "sun",
  rotate = -8,
  class: className,
}: PriceStickerProps) {
  return (
    <span
      class={cx(
        "font-display inline-grid shrink-0 place-items-center rounded-full border-2 border-ink leading-none font-extrabold text-ink",
        color === "sun" ? "bg-sun" : "bg-flame",
        className,
      )}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        fontSize: `${Math.round(size / 3)}px`,
        transform: `rotate(${rotate}deg)`,
      }}
    >
      {price}
    </span>
  );
}
