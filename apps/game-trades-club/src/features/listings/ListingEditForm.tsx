import { type ListingDetail } from "@omnium/appwrite";
import { useGtcAction } from "@omnium/query";
import { CONDITION_OPTIONS, type ListingCondition } from "@omnium/schemas";
import { useState } from "preact/hooks";
import { dollarsToCents, errorMessage } from "../../lib/format";

type ListingEditFormProps = {
  listing: ListingDetail;
  onCancel: () => void;
  onSaved: () => void;
};

export function ListingEditForm({ listing, onCancel, onSaved }: ListingEditFormProps) {
  const [description, setDescription] = useState(listing.description ?? "");
  const [condition, setCondition] = useState<ListingCondition>(listing.condition);
  const [price, setPrice] = useState(String(Math.round(listing.price / 100)));
  const action = useGtcAction();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const submit = async (event: Event) => {
    event.preventDefault();
    setFormError("");

    const priceCents = dollarsToCents(price);
    if (priceCents === null) {
      setFormError("Enter price in dollars.");
      return;
    }

    setSaving(true);
    try {
      await action.mutateAsync({
        action: "updateListing",
        listingId: listing.$id,
        listing: { description: description.trim(), condition, price: priceCents },
      });
      onSaved();
    } catch (error) {
      setFormError(errorMessage(error, "Unable to save changes. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      class="rounded-2xl border border-base-300 bg-base-100 p-5 flex flex-col gap-4"
      onSubmit={submit}
    >
      <h2 class="font-display text-lg">Edit listing</h2>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium" for="edit-listing-condition">
            Condition
          </label>
          <select
            id="edit-listing-condition"
            aria-label="Condition"
            class="select select-bordered rounded-xl"
            value={condition}
            onInput={(event) =>
              setCondition((event.currentTarget as HTMLSelectElement).value as ListingCondition)
            }
          >
            {CONDITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium" for="edit-listing-price">
            Price ($)
          </label>
          <input
            id="edit-listing-price"
            aria-label="Price ($)"
            class="input input-bordered rounded-xl"
            type="number"
            inputMode="numeric"
            min="0"
            step="1"
            required
            value={price}
            onInput={(event) => setPrice((event.currentTarget as HTMLInputElement).value)}
          />
        </div>
      </div>

      <div class="flex flex-col gap-1.5">
        <label class="text-sm font-medium" for="edit-listing-description">
          Description
        </label>
        <textarea
          id="edit-listing-description"
          aria-label="Description"
          class="textarea textarea-bordered rounded-xl min-h-32"
          maxLength={5000}
          value={description}
          onInput={(event) => setDescription((event.currentTarget as HTMLTextAreaElement).value)}
        />
      </div>

      {formError ? (
        <div class="alert alert-error rounded-xl text-sm">
          <span>{formError}</span>
        </div>
      ) : null}

      <div class="flex flex-wrap gap-2 justify-end">
        <button
          type="button"
          class="btn btn-ghost rounded-lg border border-base-300"
          onClick={onCancel}
          disabled={saving}
        >
          Cancel
        </button>
        <button type="submit" class="btn btn-primary rounded-lg" disabled={saving}>
          {saving ? "Saving..." : "Save changes"}
        </button>
      </div>
    </form>
  );
}
