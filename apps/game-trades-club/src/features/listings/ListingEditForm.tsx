import { type ListingDetail } from "@omnium/appwrite";
import { GtcActionError, useGtcAction, useShops } from "@omnium/query";
import {
  CONDITION_OPTIONS,
  MAX_LISTING_DESCRIPTION_LENGTH,
  MAX_LISTING_PRICE_CENTS,
  type ListingCondition,
} from "@omnium/schemas";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import {
  Button,
  CARD,
  cx,
  errorClass,
  fieldClass,
  hintClass,
  labelClass,
} from "../../components/ui";
import { dollarsToCents, formatPrice, formatShopOptionLabel } from "../../lib/format";

type ListingEditFormProps = {
  listing: ListingDetail;
  /** Closing the form would hide how the upload ends, so it waits. */
  addingPhotos: boolean;
  onCancel: () => void;
  onSaved: () => void;
};

/** Edits the seller's listing, in place of its description. */
export function ListingEditForm({
  listing,
  addingPhotos,
  onCancel,
  onSaved,
}: ListingEditFormProps) {
  const id = useId();
  const { data: shops = [] } = useShops();
  const [description, setDescription] = useState(listing.description ?? "");
  const [condition, setCondition] = useState<ListingCondition>(listing.condition);
  /** As typed, or null while untouched, so an old price with cents isn't rounded or refused. */
  const [typedPrice, setTypedPrice] = useState<string | null>(null);
  const [shopId, setShopId] = useState(listing.preferredShop?.$id ?? "");
  // The buyer agreed to these, so they stay as they are until the deal is done or cancelled.
  const locked = listing.status === "pending";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  // The button that opens this is in the bar at the top of the page.
  useEffect(() => headingRef.current?.focus(), []);
  const action = useGtcAction();
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState("");

  const problem = locked || typedPrice === null ? null : priceProblem(typedPrice);
  // An empty price is only wrong once they try to save it.
  const priceError = typedPrice?.trim() || submitted ? problem : null;

  // The listing's own shop is there before the list has loaded.
  const current = listing.preferredShop;
  const shopOptions =
    current && !shops.some((shop) => shop.$id === current.$id) ? [current, ...shops] : shops;

  const submit = async (event: Event) => {
    event.preventDefault();
    if (saving || addingPhotos) return;
    setFormError("");
    setSubmitted(true);
    if (problem) {
      priceRef.current?.focus();
      return;
    }

    const price = typedPrice === null ? null : dollarsToCents(typedPrice);
    setSaving(true);
    try {
      await action.mutateAsync({
        action: "updateListing",
        listingId: listing.$id,
        listing: {
          // Empty clears it.
          description: description.trim(),
          preferredShopId: shopId || null,
          ...(locked ? {} : { condition, ...(price === null ? {} : { price }) }),
        },
      });
      onSaved();
    } catch (error) {
      setFormError(
        error instanceof GtcActionError ? error.message : "Your changes weren't saved. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form class={CARD} aria-labelledby={`${id}-title`} noValidate onSubmit={submit}>
      <h2
        ref={headingRef}
        id={`${id}-title`}
        tabIndex={-1}
        class="font-display m-0 scroll-mt-24 text-2xl font-extrabold outline-none"
      >
        Edit listing
      </h2>
      {/* Always here, so a deal that arrives meanwhile is read out. */}
      <div role="status" id={`${id}-locked`}>
        {locked ? (
          <p class="mt-3 mb-0 rounded-xl border-2 border-ink bg-sun px-3.5 py-2.5 text-[15px] leading-normal font-semibold">
            The price and condition can't change while a deal is pending. You can still edit the
            photos, pickup shop and description.
          </p>
        ) : null}
      </div>

      <fieldset
        class={cx("m-0 min-w-0 border-0 p-0", locked ? "mt-5" : "mt-3")}
        disabled={locked}
        aria-describedby={locked ? `${id}-locked` : undefined}
      >
        <legend class={labelClass}>Condition</legend>
        <div class="flex flex-wrap gap-2">
          {CONDITION_OPTIONS.map((option) => {
            const checked = (locked ? listing.condition : condition) === option.value;
            return (
              <label
                key={option.value}
                class={cx(
                  "inline-flex h-11 items-center gap-2 rounded-full border-2 border-ink px-3.5 text-[15px] font-semibold transition-colors",
                  checked ? "bg-ink text-sun" : "bg-surface text-ink",
                  locked ? "cursor-not-allowed" : "cursor-pointer",
                  locked && !checked && "opacity-50",
                  !locked && !checked && "hover:bg-paper",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-condition`}
                  class="m-0 size-4 accent-flame"
                  value={option.value}
                  checked={checked}
                  onChange={() => setCondition(option.value)}
                />
                {option.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="min-w-0">
          <label class={labelClass} for={`${id}-price`}>
            Price (whole dollars)
          </label>
          <div class="relative">
            <span
              aria-hidden="true"
              class={cx(
                "pointer-events-none absolute inset-y-0 left-3.5 flex items-center font-bold",
                locked && "opacity-60",
              )}
            >
              $
            </span>
            <input
              ref={priceRef}
              id={`${id}-price`}
              class={`${fieldClass} h-12 pl-8! disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted`}
              inputMode="numeric"
              autocomplete="off"
              value={locked || typedPrice === null ? priceText(listing.price) : typedPrice}
              disabled={locked}
              readOnly={saving}
              aria-invalid={priceError !== null}
              aria-describedby={
                locked ? `${id}-locked` : priceError ? `${id}-price-error` : undefined
              }
              onInput={(event) => setTypedPrice(event.currentTarget.value)}
            />
          </div>
          {priceError ? (
            <p id={`${id}-price-error`} role="alert" class={`${errorClass} mt-1.5 mb-0`}>
              {priceError}
            </p>
          ) : null}
        </div>

        <div class="min-w-0">
          <label class={labelClass} for={`${id}-shop`}>
            Pickup shop
          </label>
          <select
            id={`${id}-shop`}
            class={`${fieldClass} h-12`}
            value={shopId}
            disabled={saving}
            onChange={(event) => setShopId(event.currentTarget.value)}
          >
            <option value="">No preference</option>
            {shopOptions.map((shop) => (
              <option key={shop.$id} value={shop.$id}>
                {formatShopOptionLabel(shop)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div class="mt-5">
        <label class={labelClass} for={`${id}-description`}>
          Description
        </label>
        <textarea
          id={`${id}-description`}
          class={`${fieldClass} resize-y py-3 leading-normal`}
          rows={5}
          maxLength={MAX_LISTING_DESCRIPTION_LENGTH}
          placeholder="What's in the box, wear, missing pieces, sleeves."
          value={description}
          readOnly={saving}
          aria-describedby={`${id}-count`}
          onInput={(event) => setDescription(event.currentTarget.value)}
        />
        <p id={`${id}-count`} class={`${hintClass} mt-1.5 mb-0 text-right`}>
          {description.length.toLocaleString("en-US")} /{" "}
          {MAX_LISTING_DESCRIPTION_LENGTH.toLocaleString("en-US")}
        </p>
      </div>

      {formError ? (
        <p role="alert" class={`${errorClass} mt-3.5 mb-0`}>
          {formError}
        </p>
      ) : null}

      <div class="mt-4 flex flex-wrap justify-end gap-3.5">
        <Button
          variant="secondary"
          size="lg"
          shadow="none"
          class="max-sm:flex-auto"
          onClick={onCancel}
          disabled={saving || addingPhotos}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="lg"
          shadow="flame"
          class="max-sm:flex-auto"
          disabled={saving || addingPhotos}
        >
          {saving ? "Saving…" : addingPhotos ? "Adding photos…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

/** A price in cents the way it's typed, e.g. "15". */
const priceText = (cents: number) => formatPrice(cents).slice(1);

/** What's wrong with the typed price, or null when it can be saved. */
function priceProblem(typed: string): string | null {
  const cents = dollarsToCents(typed);
  if (cents === null) return "Enter a whole dollar amount.";
  if (cents <= MAX_LISTING_PRICE_CENTS) return null;
  return `Enter $${(MAX_LISTING_PRICE_CENTS / 100).toLocaleString("en-US")} or less.`;
}
