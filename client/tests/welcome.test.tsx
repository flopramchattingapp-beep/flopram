import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useRouter } from "next/navigation";
import WelcomePage from "@/app/welcome/page";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn(), replace: vi.fn() })),
}));

vi.mock("../../package.json", () => ({ version: "3.7.0" }));

/**
 * Welcome flow (APK first run):
 *  - step 1: interactive buddy + a single Start button
 *  - step 2: create account / sign in / companion link options
 */
describe("WelcomePage", () => {
  beforeEach(() => {
    (useRouter as any).mockReturnValue({ push: vi.fn(), replace: vi.fn() });
  });

  it("shows the buddy and Start button first", () => {
    render(<WelcomePage />);
    expect(screen.getByRole("img", { name: "Flopram buddy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
    expect(screen.queryByText("Create an account")).not.toBeInTheDocument();
  });

  it("advances to the account-choice step on Start", () => {
    render(<WelcomePage />);
    fireEvent.click(screen.getByRole("button", { name: /start/i }));
    expect(screen.getByText("Create an account")).toBeInTheDocument();
    expect(screen.getByText("I already have an account")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /link as a companion device/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /back/i })).toBeInTheDocument();
  });

  it("goes back to the intro from the choice step", () => {
    render(<WelcomePage />);
    fireEvent.click(screen.getByRole("button", { name: /start/i }));
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
  });

  it("routes the companion link through /login?mode=link", () => {
    const push = vi.fn();
    (useRouter as any).mockReturnValue({ push, replace: vi.fn() });
    render(<WelcomePage />);
    fireEvent.click(screen.getByRole("button", { name: /start/i }));
    fireEvent.click(screen.getByRole("button", { name: /link as a companion device/i }));
    expect(push).toHaveBeenCalledWith("/login?mode=link");
  });
});
