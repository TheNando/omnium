import { gtc } from "@omnium/appwrite";
import type { ListingImage } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { coverColor } from "../../components/ListingCard";
import { cx } from "../../components/ui";
import { ListingPhotosEditor } from "./ListingPhotosEditor";

type Props = {
  listingId: string;
  images: ListingImage[];
  gameName: string;
  gameImageFileId: string | null;
  /** Swaps the thumbnails for the photo controls, for the owner. */
  isEditing: boolean;
  onBusyChange: (busy: boolean) => void;
};

type Picture = {
  key: string;
  src: string;
  thumb: string;
  alt: string;
  badge: string;
  show: string;
};

/** The seller's photos first, then the publisher's box art, labeled so it isn't taken for them. */
function pictures({ images, gameName, gameImageFileId }: Props): Picture[] {
  const list = images.map((image, i) => ({
    key: image.$id,
    src: gtc.listingImageUrl(image.fileId),
    thumb: gtc.listingThumbUrl(image.fileId),
    alt: `${gameName}, seller photo ${i + 1}`,
    badge: `Seller photo ${i + 1}`,
    show: `Show photo ${i + 1}`,
  }));
  if (gameImageFileId) {
    list.push({
      key: "box-art",
      src: gtc.gameImageUrl(gameImageFileId),
      thumb: gtc.gameThumbUrl(gameImageFileId),
      alt: `${gameName} box art`,
      badge: "Box art",
      show: "Show box art",
    });
  }
  return list;
}

/** The listing's cover, in the same color as its card, with a thumbnail per picture. */
export function ListingGallery(props: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const list = pictures(props);
  const active = list.find((picture) => picture.key === selected) ?? list[0];

  return (
    <div class="flex flex-col gap-3">
      <div
        class={cx(
          "halftone-circle relative aspect-[4/3] overflow-hidden rounded-2xl border-2 border-ink shadow-hard",
          coverColor(props.listingId),
        )}
      >
        {active ? (
          <>
            <div class="absolute inset-4 z-[1] flex items-center justify-center sm:inset-6">
              <img
                src={active.src}
                alt={active.alt}
                class="max-h-full max-w-full rounded-[10px] border-2 border-ink bg-paper p-2"
              />
            </div>
            <span class="absolute top-3.5 left-3.5 z-[2] rounded-full border-2 border-ink bg-surface px-2.5 py-0.5 text-xs font-bold text-ink">
              {active.badge}
            </span>
          </>
        ) : (
          <span
            class="font-display absolute bottom-6 left-6 text-[160px] leading-[0.78] font-extrabold select-none"
            aria-hidden="true"
          >
            {Array.from(props.gameName.trim())[0]?.toUpperCase() ?? "?"}
          </span>
        )}
      </div>

      {props.isEditing ? (
        <ListingPhotosEditor
          listingId={props.listingId}
          images={props.images}
          onBusyChange={props.onBusyChange}
        />
      ) : list.length > 1 ? (
        <ul class="m-0 flex list-none flex-wrap gap-3 p-0">
          {list.map((picture) => {
            const isActive = picture === active;
            return (
              <li key={picture.key}>
                <button
                  type="button"
                  onClick={() => setSelected(picture.key)}
                  class={cx(
                    "block size-[76px] cursor-pointer overflow-hidden rounded-[10px] border-2 border-ink bg-paper sm:size-24",
                    isActive && "ring-[3px] ring-flame",
                  )}
                  aria-label={picture.show}
                  aria-pressed={isActive}
                >
                  <img src={picture.thumb} alt="" class="size-full object-cover" loading="lazy" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {props.images.length === 0 && !props.isEditing ? (
        <p class="m-0 text-sm text-ink-muted">The seller hasn't added photos of their copy yet.</p>
      ) : null}
    </div>
  );
}
