// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Suspense, use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProductFilterBar } from "@/components/product-filter-bar";

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("ProductFilterBar", () => {
  beforeEach(() => {
    router.push.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("toggles retailers as a multi-select and keeps the search and sort", () => {
    render(<ProductFilterBar query="drill" selectedSites={["bunnings"]} sort="price-asc" />);

    expect(screen.getByRole("checkbox", { name: "Bunnings" })).toHaveProperty("checked", true);
    fireEvent.click(screen.getByRole("checkbox", { name: "JB Hi-Fi" }));

    expect(router.push).toHaveBeenLastCalledWith(
      "/?site=bunnings,jb-hi-fi&q=drill&sort=price-asc",
      { scroll: false },
    );
  });

  it("shows everything when the last retailer is unchecked", () => {
    render(<ProductFilterBar selectedSites={["bunnings"]} sort="checked-desc" />);

    fireEvent.click(screen.getByRole("checkbox", { name: "Bunnings" }));

    expect(router.push).toHaveBeenLastCalledWith("/", { scroll: false });
  });

  it("selects one tag at a time and clears it when clicked again", () => {
    const { rerender } = render(
      <ProductFilterBar selectedSites={["jb-hi-fi"]} sort="checked-desc" tag="new-lows" />,
    );

    expect(screen.getByRole("button", { name: "New lows" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "At target" }));
    expect(router.push).toHaveBeenLastCalledWith("/?site=jb-hi-fi&tag=at-target", {
      scroll: false,
    });

    rerender(<ProductFilterBar selectedSites={[]} sort="checked-desc" tag="at-target" />);
    fireEvent.click(screen.getByRole("button", { name: /At target/ }));
    expect(router.push).toHaveBeenLastCalledWith("/", { scroll: false });
  });

  it("sorts through the sort menu", () => {
    render(<ProductFilterBar selectedSites={[]} sort="checked-desc" />);

    fireEvent.click(screen.getByRole("button", { name: "Sort" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Price: high to low" }));

    expect(router.push).toHaveBeenLastCalledWith("/?sort=price-desc", { scroll: false });
  });

  it("shows a loading indicator only while a change is pending", async () => {
    let resolveNavigation: () => void = () => undefined;
    const navigation = new Promise<void>((resolve) => {
      resolveNavigation = resolve;
    });

    function Harness(): React.JSX.Element {
      const [pending, setPending] = useState<Promise<void>>();
      // Like the real router, the navigation suspends until the next page arrives.
      router.push.mockImplementation(() => setPending(navigation));

      return (
        <Suspense>
          <ProductFilterBar selectedSites={[]} sort="checked-desc" />
          {pending ? <Navigation promise={pending} /> : null}
        </Suspense>
      );
    }

    render(<Harness />);
    expect(screen.queryByRole("status", { name: "loading" })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Price dropped" }));
    });

    expect(router.push).toHaveBeenCalledWith("/?tag=price-dropped", { scroll: false });
    expect(screen.getByRole("status", { name: "loading" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Price dropped" }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    await act(async () => {
      resolveNavigation();
      await navigation;
    });

    expect(screen.queryByRole("status", { name: "loading" })).toBeNull();
  });

  it("pins to the top when scrolling down past it and hides when scrolling up", () => {
    render(<ProductFilterBar selectedSites={[]} sort="checked-desc" />);
    const bar = screen.getByRole("region", { name: "Filter and sort products" });
    const sentinel = bar.previousElementSibling as HTMLElement;
    let sentinelTop = 100;
    sentinel.getBoundingClientRect = () => ({ top: sentinelTop }) as DOMRect;

    const scrollTo = (y: number, top: number) => {
      sentinelTop = top;
      act(() => {
        Object.defineProperty(window, "scrollY", { configurable: true, value: y });
        window.dispatchEvent(new Event("scroll"));
      });
    };

    expect(bar.dataset.position).toBe("static");
    scrollTo(400, -300);
    expect(bar.dataset.position).toBe("stuck");
    scrollTo(300, -200);
    expect(bar.dataset.position).toBe("hidden");
    expect(bar.hasAttribute("inert")).toBe(true);
    scrollTo(350, -250);
    expect(bar.dataset.position).toBe("stuck");
    scrollTo(0, 100);
    expect(bar.dataset.position).toBe("static");
  });
});

function Navigation({ promise }: { promise: Promise<void> }): null {
  use(promise);
  return null;
}
