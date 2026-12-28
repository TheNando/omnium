import { type ListingDetail } from "@omnium/appwrite";
import { GtcActionError, useGtcAction, useShops } from "@omnium/query";
import { CONDITION_OPTIONS, type ListingCondition } from "@omnium/schemas";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { Button, CARD, cx, errorClass, fieldClass, labelClass } from "../../components/ui";
import { RadioTokens } from "../../components/RadioTokens";
import { dollarsToCents, formatPrice } from "../../lib/format";
import { DescriptionField, ShopField, priceProblem } from "./ListingFields";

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
        <RadioTokens
          options={CONDITION_OPTIONS}
          value={locked ? listing.condition : condition}
          onValue={setCondition}
          disabled={locked}
        />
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
          <ShopField
            label="Pickup shop"
            shops={shopOptions}
            value={shopId}
            onValue={setShopId}
            disabled={saving}
          />
        </div>
      </div>

      <div class="mt-5">
        <DescriptionField
          label="Description"
          value={description}
          onValue={setDescription}
          readOnly={saving}
        />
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
