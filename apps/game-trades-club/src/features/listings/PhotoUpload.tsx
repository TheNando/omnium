import { GtcActionError, useAddListingImage } from "@omnium/query";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, CARD, Strip, cx, hintClass } from "../../components/ui";
import { createUploadItems, runUploadQueue, type UploadItem } from "../../lib/uploads";
import { PhotoThumb } from "./PhotoPicker";
import type { NewListing } from "./SellForm";

const STATUS: Record<UploadItem["status"], string> = {
  pending: "Waiting…",
  uploading: "Adding…",
  uploaded: "Added",
  failed: "Didn't upload",
};

type Props = {
  listing: NewListing;
  /** Called with the photos that made it, once the rest are in or given up on. */
  onDone: (added: File[]) => void;
};

/** Adds the photos to a listing that was just saved, one at a time so they keep their order. */
export function PhotoUpload({ listing, onDone }: Props) {
  const addImage = useAddListingImage();
  const [items, setItems] = useState(() => createUploadItems(listing.photos));
  const [stopped, setStopped] = useState(false);
  /** What the server said about the photo that failed, if anything. */
  const [reason, setReason] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  const upload = async () => {
    setStopped(false);
    setReason("");
    const result = await runUploadQueue({
      items,
      listingId: listing.id,
      uploadImage: async (args) => {
        try {
          await addImage.mutateAsync(args);
        } catch (error) {
          if (error instanceof GtcActionError) setReason(error.message);
          throw error;
        }
      },
      onItemsChange: setItems,
    });
    if (result.every((item) => item.status === "uploaded")) onDone(filesIn(result));
    else setStopped(true);
  };

  // Once, when the listing has just been saved. Later runs come from "Try again".
  useEffect(() => void upload(), []);
  // The button that was used is gone by now.
  useEffect(() => headingRef.current?.focus(), [stopped]);

  const total = items.length;
  const added = filesIn(items).length;
  const left = total - added;
  const current = items.findIndex((item) => item.status === "uploading") + 1;

  return (
    <section class={`${CARD} max-w-[520px]`} aria-labelledby="photo-upload-title">
      {stopped ? <Strip tone="turn">{listing.game.name} is listed</Strip> : null}
      <h2
        ref={headingRef}
        id="photo-upload-title"
        tabIndex={-1}
        class="font-display m-0 text-2xl leading-[1.2] font-extrabold outline-none"
      >
        {stopped
          ? left === 1
            ? "1 photo wasn't added"
            : `${left} photos weren't added`
          : "Adding your photos"}
      </h2>
      {stopped ? null : (
        <div
          role="progressbar"
          aria-label="Photos added"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={added}
          class="mt-2.5 h-3.5 overflow-hidden rounded-full border-2 border-ink bg-surface"
        >
          <div
            class="h-full bg-ink transition-[width] motion-reduce:transition-none"
            style={{ width: `${(added / total) * 100}%` }}
          />
        </div>
      )}
      <p role="status" class="sr-only">
        {!stopped && current > 0 ? `Adding photo ${current} of ${total}…` : ""}
      </p>
      <ul class="m-0 mt-3.5 flex list-none flex-col gap-2 p-0">
        {items.map((item, index) => (
          <li key={index} class="flex items-center gap-3 text-[15px] font-semibold">
            <PhotoThumb
              photo={item.file}
              alt={`Photo ${index + 1}`}
              class="size-[52px] shrink-0 rounded-[10px] border-2 border-ink"
            />
            <span>
              {stopped && item.status === "pending" ? "Not sent yet" : STATUS[item.status]}
            </span>
          </li>
        ))}
      </ul>
      {stopped ? (
        <>
          {reason ? <p class="mt-3.5 mb-0 text-[15px] leading-normal">{reason}</p> : null}
          <div class="mt-[18px] flex flex-wrap gap-3">
            <Button size="lg" shadow="flame" class="flex-auto" onClick={() => void upload()}>
              Try again
            </Button>
            <Button
              size="lg"
              variant="secondary"
              shadow="none"
              class="flex-auto"
              onClick={() => onDone(filesIn(items))}
            >
              Continue without {left === 1 ? "it" : "them"}
            </Button>
          </div>
        </>
      ) : (
        <p class={cx(hintClass, "mt-3 mb-0 break-words")}>
          {listing.game.name} is already listed. Keep this page open until the photos are in.
        </p>
      )}
    </section>
  );
}

const filesIn = (items: UploadItem[]) =>
  items.filter((item) => item.status === "uploaded").map((item) => item.file);
