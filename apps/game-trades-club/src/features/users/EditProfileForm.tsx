import { useSetDisplayName, useSetProfilePicture } from "@omnium/query";
import { displayNameSchema } from "@omnium/schemas";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Button, CARD, errorClass, fieldClass, hintClass, labelClass } from "../../components/ui";
import { errorMessage } from "../../lib/format";
import { EditPicture, type PictureChange } from "./EditPicture";

type Props = {
  /** The saved name, or null when the member has none yet. */
  name: string | null;
  /** The saved picture, or null for none. */
  pictureUrl: string | null;
  email: string;
  /** Closes the form, after a save or on Cancel. */
  onClose: () => void;
};

/** Card for changing your own name and picture, shown in the profile band. */
export function EditProfileForm({ name: savedName, pictureUrl, email, onClose }: Props) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(savedName ?? "");
  const [invalid, setInvalid] = useState("");
  const [picture, setPicture] = useState<PictureChange>();
  const saveName = useSetDisplayName();
  const savePicture = useSetProfilePicture();
  const saving = saveName.isPending || savePicture.isPending;
  const failed = savePicture.error
    ? errorMessage(savePicture.error, "Your picture didn't save. Try again.")
    : saveName.error
      ? errorMessage(saveName.error, "Your name didn't save. Try again.")
      : null;

  useEffect(() => nameRef.current?.focus(), []);

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    if (saving) return;
    const parsed = displayNameSchema.safeParse(name);
    saveName.reset();
    savePicture.reset();
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? "Enter a name.");
      nameRef.current?.focus();
      return;
    }
    try {
      if (picture !== undefined) {
        await savePicture.mutateAsync(picture);
        // So trying again after the name fails doesn't upload it twice.
        setPicture(undefined);
      }
      if (parsed.data !== savedName) await saveName.mutateAsync(parsed.data);
    } catch {
      // Shown above the buttons.
      return;
    }
    onClose();
  };

  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      class={`${CARD} my-5 max-w-[760px] text-ink sm:my-8`}
      onSubmit={handleSubmit}
    >
      <h1
        id={`${id}-title`}
        class="font-display mt-0 mb-[18px] text-[26px] leading-tight font-extrabold"
      >
        Edit your profile
      </h1>

      <EditPicture
        name={name.trim() || savedName || "A neighbor"}
        savedUrl={pictureUrl}
        change={picture}
        disabled={saving}
        saving={savePicture.isPending}
        progress={savePicture.progress}
        onChange={(change) => {
          setPicture(change);
          savePicture.reset();
        }}
      />

      <label class={labelClass} for={`${id}-name`}>
        Name
      </label>
      <input
        ref={nameRef}
        id={`${id}-name`}
        class={`${fieldClass} h-12`}
        type="text"
        autoComplete="name"
        maxLength={50}
        value={name}
        readOnly={saving}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={`${id}-name-note`}
        onInput={(event) => {
          setName(event.currentTarget.value);
          setInvalid("");
        }}
      />
      <p id={`${id}-name-note`} class={`${invalid ? errorClass : hintClass} mt-2 mb-0`}>
        {invalid || "Everyone sees this on your listings and in messages."}
      </p>

      <dl class="mt-5 mb-0">
        <dt class={labelClass}>Sign-in email</dt>
        <dd class="m-0 text-base font-semibold wrap-anywhere">{email}</dd>
        <dd class={`${hintClass} mx-0 mt-1 mb-0`}>Only you can see this.</dd>
      </dl>

      {failed ? (
        <p
          role="alert"
          class="mt-[18px] mb-0 rounded-xl border-2 border-flame-strong bg-white px-4 py-3 text-[15px] leading-normal font-semibold text-flame-strong"
        >
          {failed}
        </p>
      ) : null}

      <div class="mt-[18px] flex flex-wrap gap-3">
        <Button type="submit" size="lg" shadow="flame" class="flex-auto" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          shadow="none"
          class="flex-auto"
          disabled={saving}
          onClick={onClose}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
