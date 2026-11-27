import { gtc } from "@omnium/appwrite";
import type { ListingImage } from "@omnium/schemas";

type Props = {
  images: ListingImage[];
  activeImage: ListingImage | null;
  onSelect: (imageId: string) => void;
  gameName: string;
  gameImageFileId: string | null;
};

/** Renders a gallery of images for a listing. */
export function ListingGallery({
  images,
  activeImage,
  onSelect,
  gameName,
  gameImageFileId,
}: Props) {
  return (
    <div class="flex flex-col gap-3">
      {activeImage ? (
        <img
          src={gtc.listingImageUrl(activeImage.fileId)}
          alt={gameName}
          class="w-full h-auto rounded-2xl border border-base-300 bg-base-200"
        />
      ) : gameImageFileId ? (
        <img
          src={gtc.gameImageUrl(gameImageFileId)}
          alt={gameName}
          class="w-full h-auto rounded-2xl border border-base-300 bg-base-200 object-contain"
        />
      ) : (
        <div class="w-full aspect-4/3 rounded-2xl border border-base-300 bg-base-200/60 flex items-center justify-center text-base-content/40">
          No image
        </div>
      )}

      {images.length > 1 ? (
        <ul class="grid grid-cols-4 gap-2">
          {images.map((image) => {
            const isActive = activeImage?.$id === image.$id;
            return (
              <li key={image.$id}>
                <button
                  type="button"
                  onClick={() => onSelect(image.$id)}
                  class={`block w-full aspect-square rounded-xl overflow-hidden border transition-colors ${
                    isActive
                      ? "border-primary ring-2 ring-primary/40"
                      : "border-base-300 hover:border-base-content/30"
                  }`}
                  aria-label={`Show image ${image.$id}`}
                  aria-pressed={isActive}
                >
                  <img
                    src={gtc.listingThumbUrl(image.fileId)}
                    alt=""
                    class="w-full h-full object-cover"
                    loading="lazy"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
