import { gtc } from "@omnium/appwrite";
import { GtcActionError, useAddListingImage } from "@omnium/query";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_LISTING_IMAGES,
  isValidImageType,
  type ListingImage,
} from "@omnium/schemas";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { cx, errorClass, hintClass, labelClass } from "../../components/ui";
import { ConfirmDialog } from "./ConfirmDialog";

type Props = {
  listingId: string;
  images: ListingImage[];
  /** True while photos are being added, so the page can wait before closing this. */
  onBusyChange: (busy: boolean) => void;
};

const TILE = "size-24 rounded-[10px] border-2 border-ink";

/** The seller's photos with a way to remove each and add more. Every change saves right away. */
export function ListingPhotosEditor({ listingId, images, onBusyChange }: Props) {
  const id = useId();
  const addImage = useAddListingImage();
  /** Photos still to be sent, the current one included. */
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<{ image: ListingImage; number: number } | null>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  /** Gets focus once the dialog closes. */
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (removing || !returnTo.current) return;
    (returnTo.current.isConnected ? returnTo.current : titleRef.current)?.focus();
    returnTo.current = null;
  }, [removing]);

  const free = Math.max(0, MAX_LISTING_IMAGES - images.length);
  const busy = uploading > 0;

  const add = async (files: File[]) => {
    if (busy || files.length === 0) return;
    const problem = filesProblem(files, free);
    setError(problem ?? "");
    if (problem) return;

    onBusyChange(true);
    // The button that was used is gone while photos are being added.
    titleRef.current?.focus();
    let current = files[0]!;
    try {
      // One at a time, so they keep the order they were picked in.
      for (const [index, file] of files.entries()) {
        current = file;
        setUploading(files.length - index);
        await addImage.mutateAsync({ listingId, file });
      }
    } catch (cause) {
      const reason = cause instanceof GtcActionError ? cause.message : "Try again.";
      setError(`${current.name} wasn't added. ${reason}`);
    } finally {
      setUploading(0);
      onBusyChange(false);
    }
  };

  return (
    <div role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
      <p ref={titleRef} id={`${id}-title`} tabIndex={-1} class={`${labelClass} outline-none`}>
        Photos
      </p>
      <ul class="m-0 flex list-none flex-wrap gap-3 p-0">
        {images.map((image, i) => (
          <li key={image.$id} class="flex flex-col items-center gap-1">
            <img
              src={gtc.listingThumbUrl(image.fileId)}
              alt={`Seller photo ${i + 1}`}
              class={`${TILE} bg-paper object-cover`}
            />
            <button
              type="button"
              class="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-bold text-ink underline decoration-2 underline-offset-3 hover:text-flame-strong disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={`Remove seller photo ${i + 1}`}
              disabled={busy}
              onClick={(event) => {
                returnTo.current = event.currentTarget;
                setError("");
                setRemoving({ image, number: i + 1 });
              }}
            >
              Remove
            </button>
          </li>
        ))}
        {Array.from({ length: Math.min(uploading, free) }, (_, i) => (
          <li
            key={`uploading-${i}`}
            class={`${TILE} flex items-center justify-center bg-line text-xs font-semibold`}
            aria-hidden="true"
          >
            {i === 0 ? "Adding…" : "Waiting…"}
          </li>
        ))}
        {!busy && free > 0 ? (
          <li>
            <label
              class={cx(
                TILE,
                "flex cursor-pointer flex-col items-center justify-center gap-0.5 border-dashed bg-surface text-center text-sm font-bold text-ink transition-colors hover:bg-paper",
                "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-flame",
              )}
            >
              <span aria-hidden="true" class="font-display text-3xl leading-none font-extrabold">
                +
              </span>
              Add photo
              <input
                type="file"
                class="sr-only"
                accept={ALLOWED_IMAGE_TYPES.join(",")}
                multiple={free > 1}
                aria-describedby={error ? `${id}-error` : `${id}-hint`}
                onChange={(event) => {
                  const input = event.currentTarget;
                  const files = Array.from(input.files ?? []);
                  // So picking the same file again after a problem counts as a change.
                  input.value = "";
                  void add(files);
                }}
              />
            </label>
          </li>
        ) : null}
      </ul>
      <p role="status" class="sr-only">
        {busy ? `Adding ${uploading === 1 ? "a photo" : `${uploading} photos`}…` : ""}
      </p>
      {error ? (
        <p id={`${id}-error`} role="alert" class={`${errorClass} mt-2 mb-0 break-words`}>
          {error}
        </p>
      ) : null}
      <p id={`${id}-hint`} class={`${hintClass} mt-2 mb-0`}>
        Up to {MAX_LISTING_IMAGES} photos. JPG, PNG or WebP, {MAX_MB} MB each. The first one is the
        cover. Photo changes save right away.
      </p>

      {removing ? (
        <ConfirmDialog
          title={`Remove photo ${removing.number}?`}
          text={removeText(removing.image, images)}
          confirm="Remove photo"
          cancel="Keep it"
          busyLabel="Removing…"
          failed="The photo wasn't removed. Try again."
          danger
          action={{ action: "removeListingImage", listingId, imageId: removing.image.$id }}
          outdated={!images.some((image) => image.$id === removing.image.$id)}
          onClose={(removed) => {
            // The photo's own button is about to go.
            if (removed) returnTo.current = titleRef.current;
            setRemoving(null);
          }}
        />
      ) : null}
    </div>
  );
}

const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);

/** Why these files can't be added, or null when they can. */
function filesProblem(files: File[], free: number): string | null {
  if (files.length > free) {
    return `You can add ${free} more ${free === 1 ? "photo" : "photos"}. Pick fewer files.`;
  }
  const wrongType = files.find((file) => !isValidImageType(file));
  if (wrongType) return `${wrongType.name} isn't a JPG, PNG or WebP photo.`;
  const tooBig = files.find((file) => file.size > MAX_IMAGE_BYTES);
  if (tooBig) return `${tooBig.name} is larger than ${MAX_MB} MB.`;
  return null;
}

function removeText(image: ListingImage, images: ListingImage[]): string {
  const isCover = images[0]?.$id === image.$id;
  return isCover && images.length > 1
    ? "It's deleted for good, and the next photo becomes the cover."
    : "It's deleted for good.";
}
