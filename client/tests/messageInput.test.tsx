import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import MessageInput from "../components/MessageInput";

vi.mock("../context/DeviceContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../context/DeviceContext")>();
  return { ...actual, useDeviceContext: () => ({ isMobile: true }) };
});

beforeEach(() => {
  vi.unstubAllGlobals();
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

describe("MessageInput voice recording", () => {
  it("cancels without sending and can record again afterward", async () => {
    const sentVoice = vi.fn();
    const stoppedTrack = vi.fn();
    const stream = { getTracks: () => [{ stop: stoppedTrack }] };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
    });

    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      static instances: FakeMediaRecorder[] = [];
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor() {
        FakeMediaRecorder.instances.push(this);
      }
      start() {}
      stop() {
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    render(<MessageInput {...props} businessName={null} onSendVoice={sentVoice} />);
    fireEvent.click(screen.getByRole("button", { name: "Record voice note" }));
    await screen.findByRole("button", { name: "Send voice note" });

    act(() => {
      FakeMediaRecorder.instances[0].ondataavailable?.({ data: new Blob(["discard me"]) });
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(sentVoice).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Record voice note" }));
    await screen.findByRole("button", { name: "Send voice note" });
    act(() => {
      FakeMediaRecorder.instances[1].ondataavailable?.({ data: new Blob(["voice note"]) });
      fireEvent.click(screen.getByRole("button", { name: "Send voice note" }));
    });

    expect(sentVoice).toHaveBeenCalledOnce();
    expect((sentVoice.mock.calls[0][0] as Blob).size).toBeGreaterThan(0);
    expect(stoppedTrack).toHaveBeenCalledTimes(2);
  });
});
