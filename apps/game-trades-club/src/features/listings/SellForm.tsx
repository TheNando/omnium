import { GtcActionError, useAddListingImage, useGtcAction, useShops } from "@omnium/query";
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ALLOWED_IMAGE_TYPES,
  CONDITION_OPTIONS,
  MAX_IMAGE_BYTES,
  MAX_LISTING_IMAGES,
  validateListingImages,
  type GameSearchResult,
  type ListingCondition,
} from "@omnium/schemas";
import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { ListingPreview } from "../../components/ListingCard";
import { MoneyInput } from "../../components/MoneyInput";
import { RadioTokens } from "../../components/RadioTokens";
import { Button, cx, errorClass, fieldClass, hintClass, labelClass } from "../../components/ui";
import { dollarsToCents, formatPrice } from "../../lib/format";
import { createUploadItems, runUploadQueue, type UploadItem } from "../../lib/uploads";
import { GamePicker } from "./GamePicker";
import { ImportLink } from "./ImportLink";
import { DescriptionField, ShopField, priceProblem } from "./ListingFields";

const CONDITION_HINTS: Record<ListingCondition, string> = {
  new: "Unplayed, as it came from the shop.",
  like_new: "Played a little, with no wear to notice.",
  good: "Some wear, but complete and ready to play.",
  fair: "Clear wear. Say what is worn or missing below.",
  poor: "Heavy wear or missing parts. Say what is wrong below.",
};

type PriceKind = "paid" | "free";
const PRICE_KINDS = [
  { value: "paid", label: "A price" },
  { value: "free", label: "Free" },
] as const;

const EMPTY = {
  game: null as GameSearchResult | null,
  condition: null as ListingCondition | null,
  kind: "paid" as PriceKind,
  /** As typed. Kept while Free is chosen, in case they change their mind. */
  price: "",
  shopId: "",
  description: "",
};

/** The form for one listing, with a preview of its card beside it on wide screens. */
export function SellForm() {
  const id = useId();
  const { data: shops = [] } = useShops();
  const createListing = useGtcAction();
  const addImage = useAddListingImage();

  const [draft, setDraft] = useState(EMPTY);
  const update = (change: Partial<typeof EMPTY>) =>
    setDraft((previous) => ({ ...previous, ...change }));
  const { game, condition, kind, price, shopId, description } = draft;

  const [uploadItems, setUploadItems] = useState<UploadItem[]>([]);
  const [photoError, setPhotoError] = useState("");
  /** Set once the listing is saved, until all its photos are in or given up on. */
  const [createdId, setCreatedId] = useState<string | null>(null);

  /** They pressed the button, so what's missing is now an error. */
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<"saving" | "uploading" | null>(null);
  /** Why the listing wasn't saved. Empty when there is no reason to show. */
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState("");

  const gameRef = useRef<HTMLInputElement>(null);
  const conditionRef = useRef<HTMLInputElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<HTMLInputElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  // Buttons lose focus when they are disabled or replaced, so give it to the next one.
  const refocus = useRef(false);
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    actionsRef.current?.querySelector("button")?.focus();
  }, [busy, createdId]);

  const problem = kind === "free" ? null : priceProblem(price);
  // An empty price is only wrong once they try to list it.
  const priceError = price.trim() || tried ? problem : null;
  /** Null until it can be saved. */
  const cents = problem ? null : kind === "free" ? 0 : dollarsToCents(price);

  const missing: { what: string; focus: () => void }[] = [];
  if (!game) missing.push({ what: "a game", focus: () => gameRef.current?.focus() });
  if (!condition) {
    missing.push({ what: "a condition", focus: () => conditionRef.current?.focus() });
  }
  if (cents === null) missing.push({ what: "a price", focus: () => priceRef.current?.focus() });

  const pickPhotos = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    const result = validateListingImages(files);
    setPhotoError(result.ok ? "" : result.message);
    setUploadItems(result.ok ? createUploadItems(files) : []);
    // Otherwise the field would still name files that won't be sent.
    if (!result.ok) input.value = "";
  };

  const finish = (message: string) => {
    setDraft(EMPTY);
    setUploadItems([]);
    setPhotoError("");
    setCreatedId(null);
    setTried(false);
    if (photosRef.current) photosRef.current.value = "";
    setSuccess(message);
  };

  const uploadPhotos = async (listingId: string) => {
    setBusy("uploading");
    const result = await runUploadQueue({
      items: uploadItems,
      listingId,
      uploadImage: async (args) => {
        await addImage.mutateAsync(args);
      },
      onItemsChange: setUploadItems,
    });
    if (result.every((item) => item.status === "uploaded")) {
      finish("Listing and images created successfully.");
    }
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    // Once it's saved, sending the form again would list the game twice.
    if (busy || createdId) return;
    setSuccess("");
    setFailure(null);
    setTried(true);
    if (!game || !condition || cents === null) {
      missing[0]?.focus();
      return;
    }

    refocus.current = true;
    setBusy("saving");
    try {
      const listingId = await createListing.mutateAsync({
        action: "createListing",
        listing: {
          description: description.trim(),
          gameId: game.$id,
          condition,
          price: cents,
          status: "open",
          preferredShopId: shopId || null,
        },
      });
      if (uploadItems.length === 0) {
        finish("Listing created successfully.");
      } else {
        setCreatedId(listingId);
        await uploadPhotos(listingId);
      }
    } catch (error) {
      setFailure(error instanceof GtcActionError ? error.message : "");
    } finally {
      setBusy(null);
    }
  };

  const retryUploads = async () => {
    if (busy || !createdId) return;
    refocus.current = true;
    try {
      await uploadPhotos(createdId);
    } finally {
      setBusy(null);
    }
  };

  const cancelUploads = () => {
    refocus.current = true;
    finish("Listing created. Remaining image uploads cancelled.");
  };

  const uploadsStopped = createdId !== null && !busy;
  let submitLabel = "List this game";
  if (busy === "saving") submitLabel = "Listing it…";
  else if (busy === "uploading") submitLabel = "Adding photos…";
  else if (failure !== null) submitLabel = "Try again";
  else if (missing.length === 0) {
    submitLabel = cents ? `List it for ${formatPrice(cents)}` : "List it for free";
  }

  return (
    <div class="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
      <form
        class="min-w-0 rounded-2xl border-2 border-ink bg-surface shadow-hard"
        aria-label="Sell a game"
        noValidate
        onSubmit={submit}
      >
        {/* What was entered can't change while it's being saved. */}
        <fieldset class="m-0 min-w-0 border-0 p-0" disabled={busy !== null || createdId !== null}>
          <Section>
            <h2 class={HEADING}>Which game?</h2>
            <GamePicker
              game={game}
              onGame={(next) => update({ game: next })}
              missing={tried && !game}
              inputRef={gameRef}
            />
          </Section>

          <Section>
            <fieldset class="m-0 min-w-0 border-0 p-0" aria-describedby={`${id}-condition`}>
              <legend class={`${HEADING} p-0`}>What condition is it in?</legend>
              <div class="mt-3">
                <RadioTokens
                  options={CONDITION_OPTIONS}
                  value={condition}
                  onValue={(next) => update({ condition: next })}
                  firstRef={conditionRef}
                />
              </div>
              <p
                id={`${id}-condition`}
                class={cx(tried && !condition ? errorClass : hintClass, "mt-2 mb-0")}
              >
                {condition
                  ? CONDITION_HINTS[condition]
                  : tried
                    ? "Choose a condition."
                    : "Pick the closest match."}
              </p>
            </fieldset>
          </Section>

          <Section>
            <fieldset class="m-0 min-w-0 border-0 p-0">
              <legend class={`${HEADING} p-0`}>What do you want for it?</legend>
              <div class="mt-3">
                <RadioTokens
                  options={PRICE_KINDS}
                  value={kind}
                  onValue={(next) => update({ kind: next })}
                />
              </div>
              {kind === "paid" ? (
                <div class="mt-4 max-w-[280px]">
                  <label class={labelClass} for={`${id}-price`}>
                    Your price
                  </label>
                  <MoneyInput
                    id={`${id}-price`}
                    value={price}
                    onValue={(next) => update({ price: next })}
                    invalid={priceError !== null}
                    describedBy={`${id}-price-hint`}
                    inputRef={priceRef}
                  />
                  <p
                    id={`${id}-price-hint`}
                    class={cx(priceError ? errorClass : hintClass, "mt-2 mb-0")}
                  >
                    {priceError ??
                      (cents === 0
                        ? "This lists it as free."
                        : "Whole dollars. Buyers can offer less.")}
                  </p>
                </div>
              ) : (
                <p class={`${hintClass} mt-2 mb-0`}>
                  Buyers see “Free” and ask you for it. There are no offers to sort out.
                </p>
              )}
            </fieldset>
          </Section>

          <Section>
            <h2 class={HEADING}>Photos</h2>
            <p class={`${hintClass} mt-1.5 mb-3.5`}>
              Optional. Without any, buyers see the box art.
            </p>
            <label class={labelClass} for={`${id}-photos`}>
              Add photos
            </label>
            <input
              ref={photosRef}
              id={`${id}-photos`}
              class={cx(
                fieldClass,
                "py-2 file:mr-3 file:cursor-pointer file:rounded-lg file:border-2 file:border-solid file:border-ink file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-bold file:text-ink",
              )}
              type="file"
              multiple
              accept={PHOTO_ACCEPT}
              aria-invalid={photoError !== ""}
              aria-describedby={`${photoError ? `${id}-photo-error ` : ""}${id}-photo-hint`}
              onChange={pickPhotos}
            />
            {photoError ? (
              <p
                id={`${id}-photo-error`}
                role="alert"
                class={`${errorClass} mt-2 mb-0 break-words`}
              >
                {photoError}
              </p>
            ) : null}
            <p id={`${id}-photo-hint`} class={`${hintClass} mt-2 mb-0`}>
              Up to {MAX_LISTING_IMAGES} photos. JPG, PNG or WebP, {MAX_MB} MB each. The first one
              is the cover.
            </p>
          </Section>

          <Section>
            <h2 class={HEADING}>Anything else?</h2>
            <div class="mt-3.5">
              <ShopField
                label="Pickup shop (optional)"
                hint="A game shop where you'd be happy to meet the buyer."
                shops={shops}
                value={shopId}
                onValue={(next) => update({ shopId: next })}
              />
            </div>
            <div class="mt-5">
              <DescriptionField
                label="Description (optional)"
                value={description}
                onValue={(next) => update({ description: next })}
              />
            </div>
          </Section>
        </fieldset>

        <div class="flex flex-col gap-4 px-[18px] pb-5 sm:px-7 sm:pb-7">
          {uploadItems.length > 0 ? <UploadList items={uploadItems} /> : null}

          {/* Always here, so the outcome is read out. */}
          <div role="status" class={cx(!success && "-mb-4")}>
            {success ? (
              <p class="m-0 rounded-xl border-2 border-ink bg-mint px-4 py-3 text-[15px] leading-normal font-semibold">
                {success}
              </p>
            ) : null}
          </div>
          {uploadsStopped ? (
            <p
              role="alert"
              class="m-0 rounded-xl border-2 border-ink bg-sun px-4 py-3 text-[15px] leading-normal font-semibold"
            >
              Listing created. Some images still need attention.
            </p>
          ) : null}
          {failure !== null && !busy ? (
            <div
              role="alert"
              class="rounded-xl border-2 border-flame-strong bg-white px-4 py-3 text-[15px] leading-normal font-semibold text-flame-strong"
            >
              <p class="m-0">Your listing wasn't saved. Everything you entered is still here.</p>
              {failure ? <p class="mt-1 mb-0">{failure}</p> : null}
            </div>
          ) : null}

          <div
            ref={actionsRef}
            class="flex flex-wrap items-center justify-end gap-x-5 gap-y-3 max-sm:flex-col max-sm:items-stretch"
          >
            {tried && !busy && missing.length > 0 ? (
              <p role="alert" class={`${errorClass} m-0 sm:flex-[1_1_240px]`}>
                Still needed: {missing.map((item) => item.what).join(", ")}.
              </p>
            ) : null}
            {uploadsStopped ? (
              <>
                <Button size="lg" shadow="flame" onClick={retryUploads}>
                  Retry failed uploads
                </Button>
                <Button size="lg" variant="secondary" shadow="none" onClick={cancelUploads}>
                  Cancel remaining uploads
                </Button>
              </>
            ) : (
              <Button type="submit" size="lg" shadow="flame" disabled={busy !== null}>
                {submitLabel}
              </Button>
            )}
          </div>
        </div>
      </form>

      <aside class="hidden min-w-0 flex-col gap-7 lg:flex">
        <section aria-labelledby={`${id}-preview`}>
          <h2 id={`${id}-preview`} class={labelClass}>
            What buyers will see
          </h2>
          <ListingPreview game={game} condition={condition} price={cents} />
        </section>
        <section class="focus-ink rounded-2xl border-2 border-ink bg-sun px-6 py-[22px] shadow-hard">
          <h2 class="font-display m-0 text-[22px] leading-[1.2] font-extrabold">Selling a few?</h2>
          <p class="mt-1.5 mb-1 text-[15px] leading-normal">
            List your whole BoardGameGeek For Trade list at once.
          </p>
          <ImportLink>Import from BGG</ImportLink>
        </section>
      </aside>
    </div>
  );
}

const HEADING = "font-display m-0 text-2xl leading-[1.2] font-extrabold";
const MAX_MB = MAX_IMAGE_BYTES / (1024 * 1024);
const PHOTO_ACCEPT = [
  ...ALLOWED_IMAGE_EXTENSIONS.map((extension) => `.${extension}`),
  ...ALLOWED_IMAGE_TYPES,
].join(",");

const Section = ({ children }: { children: ComponentChildren }) => (
  <div class="border-t-2 border-ink px-[18px] py-[22px] first:border-t-0 sm:px-7 sm:py-[26px]">
    {children}
  </div>
);

function UploadList({ items }: { items: UploadItem[] }) {
  const uploaded = items.filter((item) => item.status === "uploaded").length;
  return (
    <div class="rounded-xl border-2 border-ink bg-paper px-4 py-3">
      <h2 class="font-display m-0 text-lg font-extrabold">Image uploads</h2>
      <p role="status" class={`${hintClass} mt-0.5 mb-0`}>
        {uploaded} of {items.length} uploaded
      </p>
      <ul class="m-0 mt-2 flex list-none flex-col gap-1.5 p-0 text-[15px]">
        {items.map((item, index) => (
          <li key={index} class="flex items-center justify-between gap-3">
            <span class="min-w-0 truncate font-semibold">{item.file.name}</span>
            <span class="shrink-0 text-ink-muted capitalize">{item.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
