import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { AppwriteException, Client, Storage, type UploadProgress } from "appwrite";
import { JPEG, PNG, jpegWith } from "./photoFixtures.ts";

type Upload = {
  bucketId: string;
  fileId: string;
  file: File;
  permissions: string[];
  onProgress?: (progress: UploadProgress) => void;
};
const createFile = vi.fn(async ({ fileId }: Upload) => ({ $id: fileId }));
const deleteFile = vi.fn(async (_file: { bucketId: string; fileId: string }) => ({}));
const createExecution = vi.fn(async (_execution: { body: string }) => answer({ ok: true }));
const answer = (result: object) => ({ responseBody: JSON.stringify({ id: "me", ...result }) });
let avatarUrl: string | null;
const row = () => ({
  $id: "me",
  $createdAt: "2026-12-01T00:00:00.000Z",
  $updatedAt: "2026-12-01T00:00:00.000Z",
  name: "Nando",
  avatarUrl,
});
const real = new Storage(new Client().setEndpoint("https://api.test/v1").setProject("p"));
vi.mock("../src/client.ts", () => ({
  appwrite: () => ({
    storage: {
      createFile,
      deleteFile,
      getFilePreview: real.getFilePreview.bind(real),
    },
    functions: { createExecution },
    tables: { getRow: async () => row(), listRows: async () => ({ rows: [row()] }) },
  }),
}));

const { PhotoMetadataError, getProfile, getProfiles, setProfilePicture } =
  await import("../src/gtc.ts");

const photo = new File([PNG], "me.png", { type: "image/png" });
const sentAction = () => JSON.parse(createExecution.mock.calls[0]![0].body) as object;

beforeEach(() => {
  vi.clearAllMocks();
  avatarUrl = null;
});

describe("setProfilePicture", () => {
  test("uploads a file only the caller can delete, then hands it to the Function", async () => {
    await setProfilePicture(photo, "me");
    const upload = createFile.mock.calls[0]![0];
    expect(upload.bucketId).toBe("profile-pictures");
    expect(upload.permissions).toEqual(['read("user:me")', 'delete("user:me")']);
    expect(sentAction()).toEqual({ action: "setProfilePicture", fileId: upload.fileId });
    expect(deleteFile).not.toHaveBeenCalled();
  });

  test("removes location data before the upload", async () => {
    await setProfilePicture(new File([new Uint8Array(jpegWith(JPEG, 6))], "home.jpg"), "me");
    const { file } = createFile.mock.calls[0]![0];
    expect(file.name).toBe("photo.jpg");
    expect(await file.text()).not.toContain("SpyCamera");
    expect(file.size).toBeLessThanOrEqual(JPEG.length + 40);
  });

  test("uploads nothing when the picture can't be cleaned", async () => {
    await expect(setProfilePicture(new File(["x"], "me.png"), "me")).rejects.toThrow(
      PhotoMetadataError,
    );
    expect(createFile).not.toHaveBeenCalled();
    expect(createExecution).not.toHaveBeenCalled();
  });

  test("removing uploads nothing", async () => {
    await setProfilePicture(null, "me");
    expect(sentAction()).toEqual({ action: "setProfilePicture", fileId: null });
    expect(createFile).not.toHaveBeenCalled();
  });

  test("reports progress without passing the end of the file", async () => {
    createFile.mockImplementationOnce(async ({ fileId, onProgress }) => {
      onProgress?.({
        $id: fileId,
        progress: 100,
        sizeUploaded: 1e9,
        chunksTotal: 1,
        chunksUploaded: 1,
      });
      return { $id: fileId };
    });
    const onProgress = vi.fn();
    await setProfilePicture(photo, "me", onProgress);
    const { size } = createFile.mock.calls[0]![0].file;
    expect(onProgress).toHaveBeenCalledWith({ loaded: size, total: size });
  });

  test("a refusal says why, and the upload is deleted", async () => {
    createExecution.mockResolvedValueOnce(
      answer({ ok: false, error: "conflict", message: "Try again." }),
    );
    await expect(setProfilePicture(photo, "me")).rejects.toThrow(
      "Your picture didn't save. Try again.",
    );
    const { fileId } = createFile.mock.calls[0]![0];
    expect(deleteFile).toHaveBeenCalledWith({ bucketId: "profile-pictures", fileId });
  });

  test.each([
    [401, "", "You're signed out. Sign in again to change your picture."],
    [429, "", "Too many attempts. Wait a few minutes and try again."],
    [400, "storage_invalid_file_size", "That picture is too large. Try a smaller one."],
    [400, "storage_file_type_unsupported", "Pictures must be JPG, PNG or WebP."],
    [500, "", "Your picture didn't upload. Check your connection and try again."],
  ])("explains a %i %s, and leaves no part of the file", async (code, type, message) => {
    createFile.mockRejectedValueOnce(new AppwriteException("raw", code, type));
    // Cleaning up may fail too. The first error is the one to show.
    deleteFile.mockRejectedValueOnce(new Error("offline"));
    await expect(setProfilePicture(photo, "me")).rejects.toThrow(message);
    expect(createExecution).not.toHaveBeenCalled();
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });

  test("a failed removal says so", async () => {
    createExecution.mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(setProfilePicture(null, "me")).rejects.toThrow(
      "Your picture wasn't removed. Check your connection and try again.",
    );
    expect(deleteFile).not.toHaveBeenCalled();
  });
});

describe("reading profiles", () => {
  test("an uploaded picture gets an address on this server", async () => {
    avatarUrl = "profile-pictures/pic1";
    const url = new URL((await getProfile("me"))!.avatarUrl!);
    expect(url.origin + url.pathname).toBe(
      "https://api.test/v1/storage/buckets/profile-pictures/files/pic1/preview",
    );
    expect((await getProfiles(["me"])).get("me")!.avatarUrl).toBe(url.href);
  });

  test("no picture and one stored elsewhere stay as they are", async () => {
    expect((await getProfile("me"))!.avatarUrl).toBeNull();
    avatarUrl = "https://elsewhere.test/me.jpg";
    expect((await getProfile("me"))!.avatarUrl).toBe(avatarUrl);
  });
});
