import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { gtcActionSchema, profilePictureRef } from "@omnium/schemas";
import { runAction, type Deps } from "../src/actions.ts";
import { FakeStore } from "./fakeStore.ts";

let store: FakeStore;
let logError: ReturnType<typeof vi.fn<(message: string) => void>>;
const down = async () => {
  throw new Error("down");
};

const set = (fileId: string | null, userId = "alice") => {
  const deps: Deps = {
    store,
    fetchGameInfo: down,
    fetchCollection: down,
    newId: () => "id",
    now: () => new Date(),
    logError,
  };
  return runAction(
    deps,
    gtcActionSchema.parse({ action: "setProfilePicture", fileId, userId: "bob" }),
    userId,
  );
};
const avatarUrl = (userId = "alice") => store.profiles.get(userId)?.avatarUrl;
/** Alice's profile shows this picture, and it is the only file in the bucket. */
const expectPicture = (fileId: string | null) => {
  expect(avatarUrl()).toBe(fileId && profilePictureRef(fileId));
  expect([...store.pictures.keys()]).toEqual(fileId ? [fileId] : []);
};

beforeEach(async () => {
  store = new FakeStore();
  logError = vi.fn();
  store.addUser("alice");
  store.addUser("bob");
  store.addPicture("old", "alice");
  expect(await set("old")).toMatchObject({ ok: true });
});

describe("setting a picture", () => {
  test("saves it on the caller's profile, and the uploader can't delete the file any more", () => {
    expectPicture("old");
    expect(avatarUrl("bob")).toBeUndefined();
    expect(store.pictures.get("old")!.$permissions).toEqual(['read("user:alice")']);
  });

  test("changing it deletes the old file and keeps the name", async () => {
    store.addPicture("new", "alice");
    expect(await set("new")).toMatchObject({ ok: true });
    expectPicture("new");
    expect(store.profiles.get("alice")!.name).toBe("alice");
  });

  test("removing it deletes the file, and removing it again is fine", async () => {
    expect(await set(null)).toMatchObject({ ok: true });
    expectPicture(null);
    expect(await set(null)).toMatchObject({ ok: true });
  });

  test("a picture stored elsewhere is replaced without deleting anything", async () => {
    store.profiles.get("alice")!.avatarUrl = "https://elsewhere.test/old";
    expect(await set(null)).toMatchObject({ ok: true });
    expect(avatarUrl()).toBeNull();
    expect(store.pictures.has("old")).toBe(true);
  });
});

describe("refusals", () => {
  test("someone else's upload, which stays", async () => {
    store.addPicture("bobs", "bob");
    expect(await set("bobs")).toMatchObject({ error: "not_found" });
    expect(avatarUrl()).toBe(profilePictureRef("old"));
    expect(store.pictures.has("bobs")).toBe(true);
  });

  test("a member whose id only starts the same", async () => {
    store.addUser("ali");
    store.addPicture("new", "alice");
    expect(await set("new", "ali")).toMatchObject({ error: "not_found" });
    expect(store.pictures.has("new")).toBe(true);
  });

  test("a picture that another member's profile uses", async () => {
    expect(await set("old", "bob")).toMatchObject({ error: "not_found" });
    expectPicture("old");
  });

  test("a file in another bucket, or none at all", async () => {
    store.addFile("photo", "alice");
    expect(await set("photo")).toMatchObject({ error: "not_found" });
    expect(await set("missing")).toMatchObject({ error: "not_found" });
    expect(store.files.has("photo")).toBe(true);
    expectPicture("old");
  });

  test.each(["../../listing-images/files/photo", "..", "a/b", ""])("the id %j", (fileId) => {
    expect(gtcActionSchema.safeParse({ action: "setProfilePicture", fileId }).success).toBe(false);
  });

  test("other file types, which are deleted", async () => {
    store.addPicture("svg", "alice", "image/svg+xml");
    expect(await set("svg")).toMatchObject({ error: "invalid_request" });
    expectPicture("old");
  });
});

describe("when something goes wrong halfway", () => {
  beforeEach(() => store.addPicture("new", "alice"));

  test.each(["claimPicture", "getProfile", "replaceAvatarUrl"] as const)(
    "a failing %s keeps the old picture and drops the upload",
    async (step) => {
      vi.spyOn(store, step).mockImplementationOnce(down);
      expect(await set("new")).toMatchObject({ error: "internal" });
      expectPicture("old");
    },
  );

  test("a change that was saved despite an error answer is a success", async () => {
    const replace = store.replaceAvatarUrl.bind(store);
    vi.spyOn(store, "replaceAvatarUrl").mockImplementationOnce(async (...args) => {
      await replace(...args);
      return down();
    });
    expect(await set("new")).toMatchObject({ ok: true });
    expectPicture("new");
  });

  test("with the outcome unknown, both files stay", async () => {
    vi.spyOn(store, "replaceAvatarUrl").mockImplementationOnce(async () => {
      vi.spyOn(store, "getProfile").mockImplementationOnce(down);
      return down();
    });
    expect(await set("new")).toMatchObject({ error: "internal" });
    expect([...store.pictures.keys()]).toEqual(["old", "new"]);
  });

  test("an old file that can't be deleted is logged, and the new picture stays", async () => {
    vi.spyOn(store, "deletePicture").mockImplementationOnce(down);
    expect(await set("new")).toMatchObject({ ok: true });
    expect(avatarUrl()).toBe(profilePictureRef("new"));
    expect(logError).toHaveBeenCalledWith(expect.stringContaining("old"));
  });

  test("an old file that isn't the member's is never deleted", async () => {
    store.addPicture("bobs", "bob");
    await set("bobs", "bob");
    store.profiles.get("alice")!.avatarUrl = profilePictureRef("bobs");
    expect(await set("new")).toMatchObject({ ok: true });
    expect(avatarUrl()).toBe(profilePictureRef("new"));
    expect(store.pictures.has("bobs")).toBe(true);
  });

  test("two changes at once leave one picture and one file", async () => {
    store.addPicture("newer", "alice");
    const results = await Promise.all([set("new"), set("newer")]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(store.pictures.size).toBe(1);
    expectPicture([...store.pictures.keys()][0]!);
  });

  test("a name saved at the same time doesn't bring the old picture back", async () => {
    store.users.set("alice", { name: "Alice T." });
    const rename = store.updateProfileName.bind(store);
    vi.spyOn(store, "updateProfileName").mockImplementationOnce(async (...args) => {
      await store.replaceAvatarUrl("alice", profilePictureRef("old"), null);
      await rename(...args);
    });
    expect(await set("new")).toMatchObject({ ok: true });
    expect(store.profiles.get("alice")).toMatchObject({
      name: "Alice T.",
      avatarUrl: profilePictureRef("new"),
    });
  });
});
