import { useState } from "preact/hooks";
import { cx } from "./ui";

const COLORS = ["bg-sun", "bg-sea", "bg-line", "bg-mint"];

type PictureProps = { name: string; imageUrl: string | null | undefined };

/** A member's picture, or their initial without one or when it doesn't load. Fills its parent. */
export function PictureOrInitial({ name, imageUrl }: PictureProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!imageUrl || imageUrl === failedUrl) return <>{name.slice(0, 1).toUpperCase()}</>;
  return (
    <img
      src={imageUrl}
      alt=""
      referrerpolicy="no-referrer"
      class="size-full object-cover"
      onError={() => setFailedUrl(imageUrl)}
    />
  );
}

type Props = {
  /** Picks the color, so a person keeps theirs. */
  id: string;
  name: string;
  imageUrl?: string | null | undefined;
};

/** Round picture or initial. Decorative: always put the name next to it. */
export function Avatar({ id, name, imageUrl }: Props) {
  const sum = id.split("").reduce((total, letter) => total + letter.charCodeAt(0), 0);
  return (
    <span
      aria-hidden="true"
      class={cx(
        "font-display grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-ink text-lg font-extrabold text-ink",
        COLORS[sum % COLORS.length],
      )}
    >
      <PictureOrInitial name={name} imageUrl={imageUrl} />
    </span>
  );
}
