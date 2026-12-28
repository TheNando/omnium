type UploadStatus = "pending" | "uploading" | "uploaded" | "failed";

/** Tracks an image file and its upload progress for a listing. */
export type UploadItem = {
  file: File;
  status: UploadStatus;
};

/** Creates pending upload records for selected files. */
export function createUploadItems(files: File[]): UploadItem[] {
  return files.map((file) => ({
    file,
    status: "pending",
  }));
}

/** Uploads pending images sequentially, stopping after the first failure. */
export async function runUploadQueue({
  items,
  listingId,
  uploadImage,
  onItemsChange,
}: {
  items: UploadItem[];
  listingId: string;
  uploadImage: (args: { listingId: string; file: File }) => Promise<void>;
  onItemsChange?: (items: UploadItem[]) => void;
}) {
  const nextItems = [...items];

  for (let index = 0; index < nextItems.length; index += 1) {
    const current = nextItems[index];
    if (current.status !== "pending" && current.status !== "failed") continue;

    nextItems[index] = {
      ...current,
      status: "uploading",
    };
    onItemsChange?.([...nextItems]);

    try {
      await uploadImage({ listingId, file: current.file });
      nextItems[index] = {
        ...nextItems[index],
        status: "uploaded",
      };
      onItemsChange?.([...nextItems]);
    } catch {
      nextItems[index] = {
        ...nextItems[index],
        status: "failed",
      };
      onItemsChange?.([...nextItems]);
      break;
    }
  }

  return nextItems;
}
