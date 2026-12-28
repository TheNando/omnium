import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_LISTING_IMAGES,
  isValidImageType,
} from "@omnium/schemas";
import type { ButtonHTMLAttributes } from "preact";
import { cx } from "../../components/ui";

export const PHOTO_TILE = "size-24 rounded-[10px] border-2 border-ink";

const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);
export const PHOTO_HINT = `Up to ${MAX_LISTING_IMAGES} photos. JPG, PNG or WebP, ${MAX_MB} MB each. The first one is the cover.`;
export const PHOTO_PRIVACY =
  "Photos are public, so anyone can see them on your listing. We remove location and other hidden details before upload.";
/** For a file input's `accept`. */
export const ACCEPT = [
  ...ALLOWED_IMAGE_EXTENSIONS.map((extension) => `.${extension}`),
  ...ALLOWED_IMAGE_TYPES,
].join(",");

type AddPhotoTileProps = {
  /** How many more photos fit. */
  free: number;
  describedBy: string;
  onFiles: (files: File[]) => void;
};

/** Dashed tile that opens the file picker. */
export function AddPhotoTile({ free, describedBy, onFiles }: AddPhotoTileProps) {
  return (
    <label
      class={cx(
        PHOTO_TILE,
        "flex cursor-pointer flex-col items-center justify-center gap-0.5 border-dashed bg-surface text-center text-sm font-bold text-ink transition-colors hover:bg-paper",
        "focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-flame",
        "has-disabled:pointer-events-none has-disabled:opacity-50",
      )}
    >
      <span aria-hidden="true" class="font-display text-3xl leading-none font-extrabold">
        +
      </span>
      Add photo
      <input
        type="file"
        class="sr-only"
        accept={ACCEPT}
        multiple={free > 1}
        aria-describedby={describedBy}
        onChange={(event) => {
          const input = event.currentTarget;
          const files = Array.from(input.files ?? []);
          // So picking the same file again after a problem counts as a change.
          input.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </label>
  );
}

type RemoveButtonProps = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "disabled" | "onClick"
>;

/** The "Remove" under a photo. Its `aria-label` has to say which one. */
export const RemovePhotoButton = (props: RemoveButtonProps) => (
  <button
    {...props}
    type="button"
    class="min-h-11 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-bold text-ink underline decoration-2 underline-offset-3 hover:text-flame-strong disabled:cursor-not-allowed disabled:opacity-50"
  >
    Remove
  </button>
);

/** Why these files can't be added, or null when they can. */
export function filesProblem(files: File[], free: number): string | null {
  if (files.length > free) {
    return `You can add ${free} more ${free === 1 ? "photo" : "photos"}. Pick fewer files.`;
  }
  const wrongType = files.find((file) => !isValidImageType(file));
  if (wrongType) return `${wrongType.name} isn't a JPG, PNG or WebP photo.`;
  const tooBig = files.find((file) => file.size > MAX_IMAGE_BYTES);
  if (tooBig) return `${tooBig.name} is larger than ${MAX_MB} MB.`;
  return null;
}
