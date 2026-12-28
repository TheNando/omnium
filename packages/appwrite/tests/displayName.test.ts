import { beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { AppwriteException } from "appwrite";

const updateName = vi.fn();
const createExecution = vi.fn();
const answer = (result: object) => ({ responseBody: JSON.stringify(result) });
const profile = {
  $id: "me",
  $createdAt: "2026-12-01T00:00:00.000Z",
  $updatedAt: "2026-12-01T00:00:00.000Z",
  name: "Nando",
  avatarUrl: null,
};
vi.mock("../src/client.ts", () => ({
  appwrite: () => ({
    account: {
      updateName,
      get: async () => ({ $id: "me", email: "me@example.com", name: "Nando" }),
    },
    functions: { createExecution },
    tables: { getRow: async () => profile, listRows: async () => ({ rows: [profile] }) },
    teams: { list: async () => ({ teams: [] }) },
  }),
}));

const { getCurrentUser, setDisplayName } = await import("../src/gtc.ts");

describe("setDisplayName", () => {
  beforeEach(() => {
    updateName.mockReset().mockResolvedValue({});
    createExecution.mockReset().mockResolvedValue(answer({ ok: true, id: "me", created: false }));
  });

  test("changes the account name, then copies it to the profile", async () => {
    await setDisplayName(" Nando ");
    expect(updateName).toHaveBeenCalledWith({ name: "Nando" });
    expect(createExecution).toHaveBeenCalledTimes(1);
  });

  test.each([
    [401, "You're signed out. Sign in again to change your name."],
    [429, "Too many attempts. Wait a few minutes and try again."],
    [500, "Your name didn't save. Check your connection and try again."],
  ])("explains a %i", async (code, message) => {
    updateName.mockRejectedValue(new AppwriteException("raw", code));
    await expect(setDisplayName("Nando")).rejects.toThrow(message);
  });

  test("a refused copy is a failure, not a silent success", async () => {
    createExecution.mockResolvedValue(
      answer({ ok: false, error: "internal", message: "Try later." }),
    );
    await expect(setDisplayName("Nando")).rejects.toThrow("Your name didn't save. Try later.");
  });

  test("a failed copy doesn't break the signed-in user, who copies it again", async () => {
    createExecution.mockRejectedValueOnce(new Error("offline"));
    await expect(setDisplayName("Nando")).rejects.toThrow("Your name didn't save.");
    expect(await getCurrentUser()).toMatchObject({ id: "me", name: "Nando" });
    expect(createExecution).toHaveBeenCalledTimes(2);
  });
});
