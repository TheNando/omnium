import { useState, useMemo, useEffect, useRef } from "preact/hooks";
import { gtc, type HeroListing } from "@omnium/appwrite";
import { useHeroListings } from "@omnium/query";
import { shuffle } from "../../lib/array";
import { formatCondition, formatPrice } from "../../lib/format";

type MiniCard = {
  title: string;
  meta: string;
  accent: (typeof ACCENTS)[number];
  emoji: string;
  imageUrl: string | null;
  byline: string | null;
};

const ACCENTS = [
  "#dfe3d4", // green
  "#f8e8cc", // yellow
  "#f8dfd6", // pink
  "#ebdce6", // purple
  "#d1ddeb", // blue
];

const HERO_CARDS: Array<Partial<MiniCard>> = [
  {
    title: "Wingspan",
    meta: "Like new · $42",
    emoji: "🐦",
  },
  {
    title: "Brass: Birmingham",
    meta: "Good · $30",
    emoji: "🏭",
  },
  { title: "Catan", meta: "Open box · $25", emoji: "🐑" },
  {
    title: "Ticket to Ride",
    meta: "Good · $30",
    emoji: "🚂",
  },
  {
    title: "Carcassonne",
    meta: "Like new · $30",
    emoji: "🏰",
  },
  { title: "Pandemic", meta: "Good · $20", emoji: "🦠" },
  {
    title: "7 Wonders",
    meta: "Like new · $28",
    emoji: "🏛️",
  },
  { title: "Azul", meta: "Open box · $24", emoji: "🎨" },
  { title: "Splendor", meta: "Good · $30", emoji: "💎" },
  {
    title: "Terraforming Mars",
    meta: "Like new · $48",
    emoji: "🚀",
  },
  { title: "Root", meta: "Good · $40", emoji: "🦝" },
  {
    title: "Everdell",
    meta: "Like new · $55",
    emoji: "🌳",
  },
  { title: "Gloomhaven", meta: "Good · $30", emoji: "⚔️" },
];

const HERO_SLOTS = 3;
const SLOT_ROTATIONS = [-6, 6, -2] as const;
const LIFT_PX = 110;
const LIFT_MS = 180;
const FLIP_MS = 300;
const FLIP_STAGGER_MS = 80;

/** Turns a real listing into a hero card. */
function listingToCard(listing: HeroListing): Partial<MiniCard> {
  const imageUrl = listing.coverImageId
    ? gtc.listingThumbUrl(listing.coverImageId)
    : listing.gameImageFileId
      ? gtc.gameThumbUrl(listing.gameImageFileId)
      : null;
  const seller = listing.seller?.name?.trim().split(/\s+/)[0];
  const place = listing.preferredShop?.name ?? "nearby";
  return {
    title: listing.gameName,
    meta: `${formatCondition(listing.condition)} · ${formatPrice(listing.price)}`,
    emoji: "🎲",
    imageUrl,
    byline: seller ? `Listed by ${seller} · ${place}` : null,
  };
}

function getRandomCards(cards: typeof HERO_CARDS, count: number): typeof HERO_CARDS {
  const shuffled = shuffle(cards);
  const colors = shuffle(ACCENTS);
  return shuffled
    .slice(0, count)
    .map((card, index) => ({ ...card, accent: colors[index % colors.length] }));
}

const d6Icon = (
  <svg
    viewBox="0 0 24 24"
    class="w-5 h-5"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <circle cx="9" cy="8" r="1" fill="currentColor" />
    <circle cx="9" cy="12" r="1" fill="currentColor" />
    <circle cx="9" cy="16" r="1" fill="currentColor" />
    <circle cx="15" cy="8" r="1" fill="currentColor" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
    <circle cx="15" cy="16" r="1" fill="currentColor" />
  </svg>
);

type MiniCardProps = {
  card: (typeof HERO_CARDS)[number];
  order: number;
  zIndex: number;
  rotate: number;
  liftX: number;
  liftY: number;
  liftPhase: "up" | "down" | null;
  onHoverStart: () => void;
  setRef: (el: HTMLDivElement | null) => void;
};

function MiniCard({
  card,
  order,
  zIndex,
  rotate,
  liftX,
  liftY,
  liftPhase,
  onHoverStart,
  setRef,
}: MiniCardProps) {
  // `shown` is the content on the front face. It only changes while the card
  // is edge-on (midway through the flip), so the swap is never visible.
  const [shown, setShown] = useState(card);
  const [flipping, setFlipping] = useState(false);
  const mounted = useRef(false);
  const { emoji, meta, title, imageUrl, byline } = shown;

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setShown(card);
      return;
    }
    const delay = order * FLIP_STAGGER_MS;
    setFlipping(true);
    const swap = window.setTimeout(() => setShown(card), delay + FLIP_MS / 2);
    const done = window.setTimeout(() => setFlipping(false), delay + FLIP_MS);
    return () => {
      clearTimeout(swap);
      clearTimeout(done);
    };
  }, [card]);

  const liftTransition = liftPhase
    ? `transform ${LIFT_MS}ms ${liftPhase === "up" ? "ease-out" : "ease-in"}`
    : `transform ${LIFT_MS}ms ease-in`;

  return (
    <div
      class="absolute w-56 sm:w-64"
      ref={setRef}
      style={
        {
          "justify-self": order === 0 ? "flex-start" : order === 2 ? "center" : "flex-end",
          top: order ? `${order * 20}%` : undefined,
          zIndex,
          transform: `rotate(${rotate}deg) translate(${liftX}px, ${liftY}px)`,
          transition: `${liftTransition}, top 500ms ease-in-out, left 500ms ease-in-out, right 500ms ease-in-out`,
        } as any
      }
      onMouseEnter={onHoverStart}
    >
      <div
        class={`flip-card relative ${flipping ? "flip" : ""}`}
        style={{ animationDelay: `${order * FLIP_STAGGER_MS}ms` }}
      >
        <div class="flip-face relative rounded-2xl border border-base-300 bg-base-100 shadow-lg p-4">
          <div
            class="aspect-4/3 rounded-xl grid place-items-center text-5xl card-accent-transition overflow-hidden"
            style={{
              backgroundColor: shown.accent,
            }}
          >
            {imageUrl ? (
              <img src={imageUrl} alt={title} class="w-full h-full object-contain" loading="lazy" />
            ) : (
              <span aria-hidden="true">{emoji}</span>
            )}
          </div>
          <div class="mt-3 flex items-baseline justify-between gap-2">
            <p class="font-display text-lg leading-tight truncate transition-opacity">{title}</p>
            <span class="text-[10px] uppercase tracking-wider text-base-content/55">Listing</span>
          </div>
          <p class="text-sm text-base-content/65 mt-0.5">{meta}</p>
          {byline && <p class="text-xs text-base-content/60 mt-1 truncate">{byline}</p>}
        </div>
        {/* Card back, shown while the front is turned away */}
        <div
          aria-hidden="true"
          class="flip-face flip-back absolute inset-0 rounded-2xl border border-base-300 bg-primary bg-dotgrid shadow-lg"
        />
      </div>
    </div>
  );
}

/** Renders the interactive stack of listing cards in the homepage hero. */
export function HeroStack() {
  const listingsQuery = useHeroListings();
  const pool = useMemo(() => {
    const real = (listingsQuery.data ?? []).map(listingToCard);
    // Fall back to sample cards until there are enough real listings to shuffle.
    return real.length >= HERO_SLOTS ? real : HERO_CARDS;
  }, [listingsQuery.data]);
  const [seed, setSeed] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  // Back-to-front order of slot indices. The last entry is the top card.
  const [stack, setStack] = useState<number[]>(() =>
    Array.from({ length: HERO_SLOTS }, (_, i) => i),
  );
  const [lift, setLift] = useState<{
    slot: number;
    phase: "up" | "down";
    dx: number;
    dy: number;
  } | null>(null);
  const timers = useRef<number[]>([]);
  const cardEls = useRef<(HTMLDivElement | null)[]>([]);

  const cards = useMemo(() => {
    return getRandomCards(pool, HERO_SLOTS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, pool]); // seed is used to trigger re-randomization

  useEffect(() => {
    return () => timers.current.forEach((t) => clearTimeout(t));
  }, []);

  const rollDie = () => {
    setIsSpinning(true);
    setSeed(Math.random());
    setTimeout(() => setIsSpinning(false), 500);
  };

  const moveToTop = (slot: number) => {
    setStack((prev) => [...prev.filter((s) => s !== slot), slot]);
  };

  // Pick the lift direction from rendered positions: rightmost card lifts
  // right, otherwise the lowest card lifts down, otherwise it lifts up.
  const getLiftVector = (slot: number) => {
    const rects = cardEls.current.map((el) => el?.getBoundingClientRect() ?? null);
    const centers = rects.map((r) =>
      r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null,
    );
    const me = centers[slot];
    if (!me) return { dx: 0, dy: -1 };

    const others = centers.filter((c, i) => c && i !== slot) as { x: number; y: number }[];
    if (others.every((c) => me.x > c.x)) return { dx: 1, dy: 0 };
    if (others.every((c) => me.y > c.y)) return { dx: 0, dy: 1 };
    return { dx: 0, dy: -1 };
  };

  const hoverCard = (slot: number) => {
    if (lift) return;
    if (stack[stack.length - 1] === slot) return; // already on top: no-op

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      moveToTop(slot);
      return;
    }

    const { dx, dy } = getLiftVector(slot);
    setLift({ slot, phase: "up", dx, dy });
    timers.current.push(
      window.setTimeout(() => {
        // Apex reached: pull the card out of the stack and push it on top.
        moveToTop(slot);
        setLift((cur) => (cur ? { ...cur, phase: "down" } : cur));
      }, LIFT_MS),
      window.setTimeout(() => setLift(null), LIFT_MS * 2),
    );
  };

  return (
    <div
      class="absolute inset-0 hover px-32 lg:p-0 float-y"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {cards.map((card, slot) => {
        const isLifting = lift?.slot === slot;
        return (
          <MiniCard
            card={card}
            order={slot}
            rotate={SLOT_ROTATIONS[slot]}
            zIndex={stack.indexOf(slot) + 1}
            liftX={isLifting && lift.phase === "up" ? lift.dx * LIFT_PX : 0}
            liftY={isLifting && lift.phase === "up" ? lift.dy * LIFT_PX : 0}
            liftPhase={isLifting ? lift.phase : null}
            onHoverStart={() => hoverCard(slot)}
            setRef={(el) => {
              cardEls.current[slot] = el;
            }}
          />
        );
      })}

      {/* Dice randomize button */}
      <button
        aria-label="Randomize cards"
        disabled={isSpinning}
        class={`absolute flex items-center justify-center rounded-xl cursor-pointer
          top-4 right-4 w-10 h-10 z-50 border-2
          text-base-content/70 bg-base-100 border-base-300
          disabled:cursor-not-allowed disabled:opacity-60 disabled:border-base-300
          transition-all
          hover:shadow-xl hover:border-primary/60 hover:text-primary ${isHovered ? "hover-float opacity-100" : "opacity-0"}
          ${isSpinning ? "spin" : "shadow-lg"}`}
        onClick={rollDie}
        title="Shuffle cards"
      >
        {d6Icon}
      </button>
    </div>
  );
}
