import { afterEach, expect, test, vi } from "vite-plus/test";
import { cleanup, render, waitFor } from "@testing-library/preact";

let location = { url: "/" };
vi.mock("preact-iso", () => ({ useLocation: () => location }));

const { useHashScroll } = await import("./useHashScroll");

afterEach(cleanup);

function Page() {
  useHashScroll();
  return <section id="how">How it works</section>;
}

test("scrolls to the element named by the URL hash", async () => {
  const scrollIntoView = vi.fn();
  location = { url: "/" };
  const { container, rerender } = render(<Page />);
  container.querySelector<HTMLElement>("#how")!.scrollIntoView = scrollIntoView;

  location = { url: "/#how" };
  rerender(<Page />);
  await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
});

test("does nothing without a hash or a matching element", async () => {
  const scrollIntoView = vi.fn();
  location = { url: "/browse" };
  const { container, rerender } = render(<Page />);
  container.querySelector<HTMLElement>("#how")!.scrollIntoView = scrollIntoView;

  location = { url: "/#missing" };
  rerender(<Page />);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(scrollIntoView).not.toHaveBeenCalled();
});
