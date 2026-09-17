import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import MessageInput from "../components/MessageInput";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: true }) };
});

beforeEach(() => {
  vi.restoreAllMocks();
});

const props = {
  onSendText: vi.fn(),
  onSendFile: vi.fn(),
  onTyping: vi.fn(),
  onStopTyping: vi.fn(),
  businessName: "Ada Salon",
};

describe("MessageInput business chips vs sticker panel (P1)", () => {
  it("shows inquiry chips, hides them while the emoji panel is open", () => {
    render(<MessageInput {...props} />);
    expect(screen.getByRole("button", { name: "Ask about hours" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open emoji picker" }));
    expect(screen.queryByRole("button", { name: "Ask about hours" })).toBeNull();
    // Panel content itself is present (space is occupied, not empty).
    expect(screen.getByRole("button", { name: "emoji" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open emoji picker" }));
    expect(screen.getByRole("button", { name: "Ask about hours" })).toBeInTheDocument();
  });

  it("renders no chips without a business context", () => {
    render(<MessageInput {...props} businessName={null} />);
    expect(screen.queryByRole("button", { name: /Ask about/ })).toBeNull();
  });
});
