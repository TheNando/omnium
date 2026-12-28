import { MAX_LISTING_IMAGES } from "@omnium/schemas";
import { useId, useRef, useState } from "preact/hooks";
import { cx, errorClass, hintClass } from "../../components/ui";
import { useFileUrl } from "../../lib/useFileUrl";
import {
  AddPhotoTile,
  PHOTO_HINT,
  PHOTO_PRIVACY,
  PHOTO_TILE,
  RemovePhotoButton,
  filesProblem,
} from "./PhotoTiles";

type Props = {
  photos: File[];
  onPhotos: (photos: File[]) => void;
  /** Classes for the "Photos" heading. */
  headingClass: string;
};

/** Photos for a listing that isn't saved yet. Nothing is sent from here. */
export function PhotoPicker({ photos, onPhotos, headingClass }: Props) {
  const id = useId();
  const [error, setError] = useState("");
  const [announced, setAnnounced] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const free = MAX_LISTING_IMAGES - photos.length;

  const add = (files: File[]) => {
    const problem = filesProblem(files, free);
    setError(problem ?? "");
    if (problem) return;
    const next = [...photos, ...files];
    onPhotos(next);
    setAnnounced(
      `${files.length === 1 ? "Photo" : `${files.length} photos`} added. ${countText(next.length)}`,
    );
    // The button that was used goes away once they're all in.
    if (next.length === MAX_LISTING_IMAGES) headingRef.current?.focus();
  };

  const remove = (index: number) => {
    const next = photos.filter((_, i) => i !== index);
    onPhotos(next);
    setError("");
    setAnnounced(`Photo ${index + 1} removed. ${countText(next.length)}`);
    headingRef.current?.focus();
  };

  return (
    <div role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}>
      <h2
        ref={headingRef}
        id={`${id}-title`}
        tabIndex={-1}
        class={cx(headingClass, "outline-none")}
      >
        Photos
      </h2>
      <p class={`${hintClass} mt-1.5 mb-3.5`}>Optional. Without any, buyers see the box art.</p>
      <ul class="m-0 flex list-none flex-wrap gap-2 p-0 sm:gap-3">
        {photos.map((photo, index) => (
          <li key={index} class="flex flex-col items-center gap-1">
            <PhotoThumb photo={photo} alt={`Your photo ${index + 1}`} class={PHOTO_TILE} />
            <RemovePhotoButton
              aria-label={`Remove photo ${index + 1}`}
              onClick={() => remove(index)}
            />
          </li>
        ))}
        {free > 0 ? (
          <li>
            <AddPhotoTile
              free={free}
              describedBy={error ? `${id}-error` : `${id}-hint`}
              onFiles={add}
            />
          </li>
        ) : null}
      </ul>
      <p role="status" class="sr-only">
        {announced}
      </p>
      {error ? (
        <p id={`${id}-error`} role="alert" class={`${errorClass} mt-2 mb-0 break-words`}>
          {error}
        </p>
      ) : null}
      <p id={`${id}-hint`} class={`${hintClass} mt-2 mb-0`}>
        {PHOTO_HINT} {PHOTO_PRIVACY}
      </p>
    </div>
  );
}

const countText = (count: number) => `${count} of ${MAX_LISTING_IMAGES} photos.`;

type PhotoThumbProps = {
  photo: File;
  alt: string;
  /** Size and border. */
  class: string;
};

/** A picked photo, cropped to a square. */
export function PhotoThumb({ photo, alt, class: className }: PhotoThumbProps) {
  const url = useFileUrl(photo);
  // The space is kept until the picture can be shown.
  return url ? (
    <img src={url} alt={alt} class={cx(className, "bg-paper object-cover")} />
  ) : (
    <span class={cx(className, "block bg-line")} />
  );
}
