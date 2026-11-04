import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import FlopBook from "../components/landing/FlopBook";
import FlopMascot from "../components/landing/FlopMascot";
import { BOOK_AUTO_MS, BOOK_FLIP_MS, BOOK_PAGES } from "../lib/landingBook";

function stubMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: () => ({
      matches,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

beforeEach(() => {
  stubMatchMedia(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // @ts-expect-error – jsdom does not implement matchMedia natively.
  delete window.matchMedia;
});

describe("FlopBook", () => {
  it("renders every spread and exposes only the current one to assistive tech", () => {
    render(<FlopBook />);

    expect(BOOK_PAGES).toHaveLength(6);
    // aria-hidden on the turned pages keeps the a11y tree to one spread.
    expect(screen.getByRole("heading", { name: "Ghost Mode" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dark Chambers" })).toBeNull();
  });

  it("advances with the next control and announces the new page", () => {
    vi.useFakeTimers();
    render(<FlopBook />);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    act(() => {
      vi.advanceTimersByTime(BOOK_FLIP_MS + 20);
    });

    expect(screen.getByRole("heading", { name: "Dark Chambers" })).toBeInTheDocument();
    expect(screen.getByText(/Page 2 of 6/)).toBeInTheDocument();
  });

  it("jumps directly from the page dots and marks the active dot", () => {
    render(<FlopBook />);

    fireEvent.click(screen.getByRole("button", { name: /Go to page 4:/ }));

    expect(screen.getByRole("heading", { name: "The everyday view" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Go to page 4:/ }),
    ).toHaveAttribute("aria-current", "true");
  });

  it("turns with the keyboard", () => {
    vi.useFakeTimers();
    render(<FlopBook />);

    const carousel = screen.getByRole("group", { name: /Screenshots of Flopram/ });
    carousel.focus();

    fireEvent.keyDown(carousel, { key: "End" });
    expect(
      screen.getByRole("heading", { name: "Start without a phone number" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(carousel, { key: "Home" });
    expect(screen.getByRole("heading", { name: "Ghost Mode" })).toBeInTheDocument();
  });

  it("auto-turns only while reduced motion is off", () => {
    vi.useFakeTimers();
    render(<FlopBook />);

    act(() => {
      vi.advanceTimersByTime(BOOK_AUTO_MS + 10);
    });
    act(() => {
      vi.advanceTimersByTime(BOOK_FLIP_MS + 20);
    });

    expect(screen.getByRole("heading", { name: "Dark Chambers" })).toBeInTheDocument();
  });

  it("stays put when the reader prefers reduced motion", () => {
    stubMatchMedia(true);
    vi.useFakeTimers();
    render(<FlopBook />);

    act(() => {
      vi.advanceTimersByTime(BOOK_AUTO_MS * 3);
    });

    expect(screen.getByRole("heading", { name: "Ghost Mode" })).toBeInTheDocument();
  });
});

describe("FlopMascot", () => {
  it("speaks a truthful line and cycles it when poked", () => {
    render(<FlopMascot />);

    const mascot = screen.getByRole("button", { name: /Flopram mascot/i });
    expect(screen.getByText("No phone number needed.")).toBeInTheDocument();
    expect(mascot).toHaveAttribute("aria-describedby", "flop-speech");

    fireEvent.click(mascot);
    expect(screen.getByText("Try Ghost Mode.")).toBeInTheDocument();
  });

  it("renders the mark as a decorative SVG with an accessible button", () => {
    const { container } = render(<FlopMascot />);

    const svg = container.querySelector("svg#flop-mascot");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: /mascot/i })).toBeInTheDocument();
  });
});
