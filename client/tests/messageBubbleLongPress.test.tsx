import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { DeviceProvider } from "../context/DeviceContext";
import MessageBubble from "../components/MessageBubble";
import { Message } from "../lib/types";

/**
 * Android long-press regression: the bottom sheet opens while the finger is
 * still down. Chrome then emits touch-derived mouse events (mousedown/click)
 * targeted at the freshly mounted backdrop; without suppressing them the
 * sheet closes the instant the finger lifts (verified in Chromium with CDP
 * touch events in addition to this test).
 */

function stubMatchMedia(coarse: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: () => ({
      matches: coarse,
      media: "(pointer: coarse)",
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

const message = {
  id: "m1",
  text: "Hello message body",
  type: "text",
  fileUrl: null,
  fileName: null,
  fileSize: null,
  duration: null,
  reactions: null,
  senderId: "u1",
  chatId: "c1",
  replyToId: null,
  sender: { id: "u1", username: "alice", avatar: null },
  readBy: "[]",
  createdAt: new Date("2026-01-02T10:30:00").toISOString(),
} as Message;

function renderBubble() {
  const utils = render(
    <DeviceProvider>
      <MessageBubble
        message={message}
        isOwn={false}
        onReact={vi.fn()}
        onReply={vi.fn()}
        onForward={vi.fn()}
        onPin={vi.fn()}
        onDelete={vi.fn()}
        onStar={vi.fn()}
        showSender
        isFirstInGroup
        isLastInGroup
        chatId="c1"
        currentUserId="u2"
      />
    </DeviceProvider>,
  );
  return { ...utils, row: utils.container.firstElementChild as HTMLElement };
}

/** Chrome marks mouse events generated from a touch this way. */
function touchDerivedMouse(type: string): MouseEvent {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "sourceCapabilities", {
    value: { firesTouchEvents: true },
  });
  return event;
}

beforeEach(() => {
  stubMatchMedia(true);
  Object.defineProperty(navigator, "userAgent", {
    writable: true,
    configurable: true,
    value: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36",
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  // @ts-expect-error – jsdom does not implement matchMedia natively.
  delete window.matchMedia;
});

describe("Android long-press sheet", () => {
  it("stays open after the touch-derived mousedown/click that follow finger lift", () => {
    vi.useFakeTimers();
    const { row } = renderBubble();

    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 120 }] });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    const dialog = screen.getByRole("dialog", { name: "Message actions" });
    const backdrop = dialog.firstElementChild as HTMLElement;

    fireEvent.touchEnd(row);

    // Compatibility events land on the backdrop, not on the bubble.
    document.dispatchEvent(touchDerivedMouse("mousedown"));
    backdrop.dispatchEvent(touchDerivedMouse("click"));

    expect(screen.getByRole("dialog", { name: "Message actions" })).toBeInTheDocument();
  });

  it("still closes when the next gesture taps the backdrop", () => {
    vi.useFakeTimers();
    const { row } = renderBubble();

    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 120 }] });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    const dialog = screen.getByRole("dialog", { name: "Message actions" });
    const backdrop = dialog.firstElementChild as HTMLElement;
    fireEvent.touchEnd(row);

    // A new touch gesture clears the suppression; this is an intentional tap.
    fireEvent.touchStart(backdrop);
    fireEvent.click(backdrop);

    expect(screen.queryByRole("dialog", { name: "Message actions" })).not.toBeInTheDocument();
  });

  it("still closes on a real (non-touch) mouse click on the backdrop", () => {
    vi.useFakeTimers();
    const { row } = renderBubble();

    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 120 }] });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    const dialog = screen.getByRole("dialog", { name: "Message actions" });
    const backdrop = dialog.firstElementChild as HTMLElement;
    fireEvent.touchEnd(row);

    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);

    expect(screen.queryByRole("dialog", { name: "Message actions" })).not.toBeInTheDocument();
  });
});
