import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { QueryClient, QueryClientProvider } from "@tanstack/preact-query";

const sendCode = vi.fn();
const verifyCode = vi.fn();
const setName = vi.fn();
const route = vi.fn();
let me: { data: unknown; isPending: boolean };

vi.mock("preact-iso", () => ({
  useLocation: () => ({ query: { returnTo: "/add-listing" }, route }),
}));
vi.mock("@omnium/query", async () => {
  const { useMutation } = await import("@tanstack/preact-query");
  return {
    useMe: () => me,
    useSendSignInCode: () => useMutation({ mutationFn: sendCode }),
    useVerifySignInCode: () => useMutation({ mutationFn: verifyCode }),
    useSetDisplayName: () => useMutation({ mutationFn: setName }),
  };
});

const { SignInPage } = await import("./SignInPage");

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SignInPage />
    </QueryClientProvider>,
  );

const type = (label: string, value: string) =>
  fireEvent.input(screen.getByLabelText(label), { target: { value } });

describe("<SignInPage />", () => {
  beforeEach(() => {
    me = { data: null, isPending: false };
    sendCode.mockReset().mockResolvedValue({ userId: "u1", phrase: "Brave Otter" });
    verifyCode.mockReset().mockResolvedValue(undefined);
    setName.mockReset().mockResolvedValue(undefined);
    route.mockReset();
  });

  afterEach(() => cleanup());

  test("emails a code, shows the security phrase, and verifies the code", async () => {
    renderPage();
    type("Email", " player@example.com ");
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));

    await screen.findByText("Brave Otter");
    expect(sendCode.mock.calls[0]![0]).toBe("player@example.com");
    expect(screen.getByText("player@example.com")).not.toBeNull();

    type("Code", "12-34 56");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(verifyCode).toHaveBeenCalled());
    expect(verifyCode.mock.calls[0]![0]).toEqual({ userId: "u1", code: "123456" });
  });

  test("shows why a code was rejected", async () => {
    verifyCode.mockRejectedValue(new Error("That code is incorrect or has expired."));
    renderPage();
    type("Email", "player@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Email me a code" }));
    await screen.findByLabelText("Code");
    type("Code", "000000");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("That code is incorrect or has expired.")).not.toBeNull();
  });

  test("asks a signed-in member without a name for a display name", async () => {
    me = { data: { id: "u1", email: "player@example.com", name: null }, isPending: false };
    renderPage();

    type("Display name", " x ");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Use at least 2 characters.")).not.toBeNull();
    expect(setName).not.toHaveBeenCalled();

    type("Display name", "  Meeple Mike ");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(setName).toHaveBeenCalled());
    expect(setName.mock.calls[0]![0]).toBe("Meeple Mike");
    expect(route).not.toHaveBeenCalled();
  });

  test("returns a named member to where they came from", async () => {
    me = { data: { id: "u1", email: "player@example.com", name: "Mike" }, isPending: false };
    renderPage();
    await waitFor(() => expect(route).toHaveBeenCalledWith("/add-listing", true));
  });
});
