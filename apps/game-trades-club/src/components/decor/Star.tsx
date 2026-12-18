/** Four-point sparkle star on a 24-unit grid. */
const STAR_PATH = "M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z";

type StarProps = {
  /** Size, position and color classes, e.g. `absolute left-[3%] top-[12%] size-5 text-sun`. */
  class?: string;
  /** Fill color. Defaults to `currentColor`, so a `text-*` class colors the star. */
  fill?: string;
};

/** Decorative Orbit four-point star. Hidden from assistive technology. */
export function Star({ class: className, fill = "currentColor" }: StarProps) {
  return (
    <svg viewBox="0 0 24 24" class={className} aria-hidden="true" focusable="false">
      <path d={STAR_PATH} fill={fill} />
    </svg>
  );
}
