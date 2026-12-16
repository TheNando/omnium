import { useId } from "preact/hooks";

/** Meeple body (no head) on a 64-unit grid. */
const MEEPLE_BODY =
  "M26.6 22.6C20.4 24 12.4 24.6 7.9 26.4 3.4 28.2 3.6 35 8.2 36.3 13.4 37.8 19.4 38.2 22.6 40.2 20.2 45.8 15.8 51.6 13.6 55.6 12.2 58.2 13.6 60 16.4 60H24.6C26.2 60 27.2 59.4 27.8 58.1L30.6 51.8C31.2 50.4 32.8 50.4 33.4 51.8L36.2 58.1C36.8 59.4 37.8 60 39.4 60H47.6C50.4 60 51.8 58.2 50.4 55.6 48.2 51.6 43.8 45.8 41.4 40.2 44.6 38.2 50.6 37.8 55.8 36.3 60.4 35 60.6 28.2 56.1 26.4 51.6 24.6 43.6 24 37.4 22.6Z";

/** A "$" centred on the origin, drawn as a stroke. */
const DOLLAR =
  "M5 -3.8C5 -5.6 3 -6.5 0 -6.5C-3 -6.5 -5 -5.3 -5 -3.3C-5 -0.9 -2.5 -0.4 0 0C2.5 0.4 5 1 5 3.3C5 5.4 3 6.5 0 6.5C-3 6.5 -5 5.6 -5 3.8M0 -9V9";

/**
 * The coin head is oversized and the body shortened so the $ stays legible at favicon and header
 * sizes; a normal-sized head turns the $ into a smudge below ~32px.
 */
const COIN = { cx: 32, cy: 17.6, r: 16.5, gap: 18.8 };
const DOLLAR_SCALE = 1.4;
const BODY_TRANSFORM = "translate(-2.56 11.6) scale(1.08 0.84)";

type LogoMarkProps = { class?: string };

/**
 * Game Trades Club mark: a meeple whose head is a $ coin.
 * The body paints with `currentColor`; the coin uses `--logo-coin` (set per theme) and falls back
 * to `currentColor`. The $ and the gap around the coin are cut out, so the background shows through.
 */
export function LogoMark({ class: className }: LogoMarkProps) {
  const id = useId();
  const bodyMask = `gtc-body-${id}`;
  const coinMask = `gtc-coin-${id}`;

  return (
    <svg viewBox="1 1 62 62" class={className} aria-hidden="true">
      <mask id={bodyMask} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <circle cx={COIN.cx} cy={COIN.cy} r={COIN.gap} fill="#000" />
      </mask>
      <mask id={coinMask} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <path
          d={DOLLAR}
          transform={`translate(${COIN.cx} ${COIN.cy}) scale(${DOLLAR_SCALE})`}
          fill="none"
          stroke="#000"
          stroke-width={4.6 / DOLLAR_SCALE}
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </mask>
      <g mask={`url(#${bodyMask})`}>
        <path d={MEEPLE_BODY} transform={BODY_TRANSFORM} fill="currentColor" />
      </g>
      <circle
        cx={COIN.cx}
        cy={COIN.cy}
        r={COIN.r}
        style={{ fill: "var(--logo-coin, currentColor)" }}
        mask={`url(#${coinMask})`}
      />
    </svg>
  );
}
