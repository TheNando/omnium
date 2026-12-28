import { useId, useRef, useState } from "preact/hooks";
import { PictureOrInitial } from "../../components/Avatar";
import { ProgressBar, buttonClass, errorClass, hintClass, labelClass } from "../../components/ui";
import { useFileUrl } from "../../lib/useFileUrl";
import { ACCEPT, RemovePhotoButton, filesProblem } from "../listings/PhotoTiles";

/** A new picture, null to remove the saved one, or undefined to keep it. */
export type PictureChange = File | null | undefined;

type Props = {
  /** Its initial shows when there is no picture. */
  name: string;
  savedUrl: string | null;
  change: PictureChange;
  disabled: boolean;
  /** While the change is being saved. */
  saving: boolean;
  /** How much of a large file is in, 0 to 1. */
  progress: number | null;
  onChange: (change: PictureChange) => void;
};

/** Picks or removes your picture. Nothing is saved until the form around it is. */
export function EditPicture({
  name,
  savedUrl,
  change,
  disabled,
  saving,
  progress,
  onChange,
}: Props) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const pickedUrl = useFileUrl(change ?? null);
  const shownUrl = change === undefined ? savedUrl : change && pickedUrl;
  const hasPicture = change === undefined ? savedUrl !== null : change !== null;

  const pick = (file: File) => {
    const found = filesProblem([file], 1) ?? (file.size === 0 ? `${file.name} is empty.` : "");
    setProblem(found);
    if (!found) onChange(file);
  };
  const remove = () => {
    setProblem("");
    onChange(savedUrl === null ? undefined : null);
    // This button is about to go away.
    inputRef.current?.focus();
  };

  const status = saving
    ? change
      ? "Uploading your picture…"
      : "Removing your picture…"
    : change
      ? "Save changes to use this picture."
      : change === null
        ? "Save changes to remove your picture."
        : "";

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      class="mb-5 flex flex-wrap items-center gap-x-[18px] gap-y-3.5"
    >
      <span
        aria-hidden="true"
        class="font-display grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-full border-2 border-ink bg-sun text-[42px] leading-none font-extrabold"
      >
        <PictureOrInitial name={name} imageUrl={shownUrl} />
      </span>
      <div class="min-w-0 flex-[1_1_200px]">
        <p id={`${id}-label`} class={`${labelClass} mt-0`}>
          Picture
        </p>
        <div class="flex flex-wrap items-center gap-x-[18px] gap-y-1">
          <label
            class={buttonClass({
              variant: "secondary",
              shadow: "none",
              class:
                "min-h-11 focus-within:outline-3 focus-within:outline-offset-3 focus-within:outline-flame has-disabled:pointer-events-none has-disabled:opacity-50",
            })}
          >
            {hasPicture ? "Change picture" : "Upload a picture"}
            <input
              ref={inputRef}
              type="file"
              class="sr-only"
              accept={ACCEPT}
              disabled={disabled}
              aria-describedby={`${id}-hint`}
              onChange={(event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                // So picking the same file again after a problem counts as a change.
                input.value = "";
                if (file) pick(file);
              }}
            />
          </label>
          {hasPicture ? (
            <RemovePhotoButton
              aria-label="Remove your picture"
              disabled={disabled}
              onClick={remove}
            />
          ) : null}
        </div>
        <p id={`${id}-hint`} class={`${hintClass} mt-2 mb-0`}>
          JPG, PNG or WebP. Without one, we show your initial.
        </p>
        <p role="status" class="m-0 text-sm leading-normal font-semibold not-empty:mt-1">
          {status}
        </p>
        {saving && progress !== null ? (
          <ProgressBar label="Picture uploaded" done={Math.round(progress * 100)} total={100} />
        ) : null}
        {problem ? (
          <p role="alert" class={`${errorClass} mt-1 mb-0 wrap-anywhere`}>
            {problem}
          </p>
        ) : null}
      </div>
    </div>
  );
}
