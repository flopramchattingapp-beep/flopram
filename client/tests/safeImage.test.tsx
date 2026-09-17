import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SafeImage from "../components/ui/SafeImage";

describe("SafeImage", () => {
  it("renders the image when a URL is provided", () => {
    render(<SafeImage src="https://example.com/a.png" alt="Avatar" className="w-10 h-10" />);
    const img = screen.getByRole("img", { name: "Avatar" });
    expect(img.getAttribute("src")).toBe("https://example.com/a.png");
  });

  it("falls back to initials content when src is missing", () => {
    const { container } = render(
      <SafeImage src={null} alt="" className="w-10 h-10" fallback={<span>AB</span>} />
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.textContent).toContain("AB");
    // No broken-image appearance: no <img> tag at all.
    expect(container.querySelector("img")).toBeNull();
  });

  it("renders the default icon tile when src fails to load", () => {
    render(<SafeImage src="https://example.com/broken.png" alt="Avatar" className="w-10 h-10" />);
    const img = screen.getByRole("img", { name: "Avatar" });
    fireEvent.error(img);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("shows a loading shimmer until the image loads", () => {
    const { container } = render(
      <SafeImage src="https://example.com/slow.png" alt="Avatar" className="w-10 h-10" />
    );
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
    fireEvent.load(screen.getByRole("img", { name: "Avatar" }));
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
