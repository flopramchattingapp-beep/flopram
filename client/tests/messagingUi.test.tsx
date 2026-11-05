import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, waitFor, cleanup } from "@testing-library/react";
import { DeviceProvider } from "../context/DeviceContext";
import MessageBubble from "../components/MessageBubble";
import { previewTextOf } from "../components/ConversationList";
import { Chat, Message } from "../lib/types";

/**
 * Messaging UI regression: message context menu (right-click / long-press),
 * keyboard navigation, Copy action, group sender condensation and the
 * conversation preview attribution rules.
 */

function stubMatchMedia(coarse) {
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

let clipboardWrite: ReturnType<typeof vi.fn>;

function baseMessage(overrides: Partial<Message> = {}): Message {
  return {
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
    ...overrides,
  } as Message;
}

function defaultHandlers(overrides = {}) {
  return {
    onReact: vi.fn(),
    onReply: vi.fn(),
    onForward: vi.fn(),
    onPin: vi.fn(),
    onDelete: vi.fn(),
    onStar: vi.fn(),
    ...overrides,
  };
}

const desktopSetup = () => {
  stubMatchMedia(false);
  Object.defineProperty(navigator, "userAgent", {
    writable: true,
    configurable: true,
    value: "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/124.0 Safari/537.36",
  });
};

const mobileSetup = () => {
  stubMatchMedia(true);
  Object.defineProperty(navigator, "userAgent", {
    writable: true,
    configurable: true,
    value: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36",
  });
};

beforeEach(() => {
  clipboardWrite = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    resizable: true,
    configurable: true,
    value: { writeText: clipboardWrite, readText: vi.fn() },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  // @ts-expect-error – jsdom does not implement matchMedia natively.
  delete window.matchMedia;
});

function renderBubble(message: Message, isOwn: boolean, handlers = defaultHandlers()) {
  const utils = render(
    <DeviceProvider>
      <MessageBubble
        message={message}
        isOwn={isOwn}
        {...handlers}
        showSender
        isFirstInGroup
        isLastInGroup
        chatId="c1"
        currentUserId={isOwn ? "u1" : "u2"}
      />
    </DeviceProvider>,
  );
  // The bubble row carries the context menu; data-message-id marks it.
  const row = utils.container.firstElementChild as HTMLElement;
  return { ...utils, row, handlers };
}

describe("MessageBubble context menu (desktop)", () => {
  it("right-click opens the context menu with Implemented actions only", () => {
    desktopSetup();
    const msg = baseMessage();
    const { row } = renderBubble(msg, true /* own */);

    fireEvent.contextMenu(row);

    const menu = screen.getByRole("menu", { name: "Message actions" });
    expect(menu).toBeInTheDocument();

    const items = [...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(items).toContain("Reply");
    expect(items).toContain("Copy");
    expect(items).toContain("Forward");
    expect(items).toContain("Pin");
    expect(items).toContain("Delete for Everyone");
    expect(items).toContain("Delete for Me");
    // Edit is only for own text messages that have an onEdit handler — absent here.
    expect(items).not.toContain("Edit");
  });

  it("right-click clips the popup inside the viewport (clamped coords)", () => {
    desktopSetup();
    const { row } = renderBubble(baseMessage(), true);

    // jsdom rects are zero; a zero-rect anchor must still produce coords
    // clamped inside the window (never negative).
    fireEvent.contextMenu(row);

    const menu = screen.getByRole("menu", { name: "Message actions" });
    const left = parseFloat(menu.style.left);
    const top = parseFloat(menu.style.top);
    expect(left).toBeLessThanOrEqual(window.innerWidth - 208);
    expect(left).toBeGreaterThanOrEqual(8);
    expect(top).toBeGreaterThanOrEqual(8);
    expect(top).toBeLessThanOrEqual(window.innerHeight - 8);
  });

  it("Copy writes the message text to the clipboard and closes the menu", async () => {
    desktopSetup();
    const { row } = renderBubble(baseMessage(), false /* other's message */);

    fireEvent.contextMenu(row);
    const menu = screen.getByRole("menu", { name: "Message actions" });
    const copyItem = [...menu.querySelectorAll('[role="menuitem"]')].find((b) =>
      b.textContent?.startsWith("Copy"),
    ) as HTMLButtonElement;
    expect(copyItem).toBeTruthy();

    await act(async () => {
      fireEvent.click(copyItem);
    });

    expect(clipboardWrite).toHaveBeenCalledWith("Hello message body");
    await waitFor(() =>
      expect(screen.queryByRole("menu", { name: "Message actions" })).toBeNull(),
    );
  });

  it("Reply from the menu calls onReply with the message", () => {
    desktopSetup();
    const { row, handlers } = renderBubble(baseMessage(), true);

    fireEvent.contextMenu(row);
    const menu = screen.getByRole("menu", { name: "Message actions" });
    const replyItem = [...menu.querySelectorAll('[role="menuitem"]')].find((b) =>
      b.textContent?.startsWith("Reply"),
    ) as HTMLButtonElement;
    fireEvent.click(replyItem);

    expect(handlers.onReply).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));
    expect(screen.queryByRole("menu", { name: "Message actions" })).toBeNull();
  });

  it("supports keyboard navigation and Escape to close", () => {
    desktopSetup();
    const { row } = renderBubble(baseMessage(), true);

    fireEvent.contextMenu(row);
    const menu = screen.getByRole("menu", { name: "Message actions" });
    const items = [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    expect(items.length).toBeGreaterThan(2);

    // First item is focused on open.
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(items[items.length - 1]);

    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Message actions" })).toBeNull();
  });

  it("closes on outside mousedown", () => {
    desktopSetup();
    const { row } = renderBubble(baseMessage(), true);

    fireEvent.contextMenu(row);
    expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeNull();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu", { name: "Message actions" })).toBeNull();
  });

  it("media messages expose no Copy action (only implemented actions)", () => {
    desktopSetup();
    const { row } = renderBubble(baseMessage({ text: null, type: "image", fileUrl: "/u.jpg" }), false);

    fireEvent.contextMenu(row);
    const menu = screen.getByRole("menu", { name: "Message actions" });
    const items = [...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(items).not.toContain("Copy");
  });
});

describe("MessageBubble context menu (mobile long-press)", () => {
  it("long-press opens the bottom-sheet menu with the same actions", () => {
    vi.useFakeTimers();
    mobileSetup();
    const { row } = renderBubble(baseMessage(), false);

    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 300 }] });
    act(() => {
      vi.advanceTimersByTime(450);
    });

    const sheet = screen.getByRole("dialog", { name: "Message actions" });
    const items = [...sheet.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
    expect(items).toContain("Reply");
    expect(items).toContain("Copy");
    expect(items).toContain("Forward");
    expect(items).toContain("Pin");
    expect(items).toContain("Delete for Me");
  });

  it("a moving touch cancels the long-press", () => {
    vi.useFakeTimers();
    mobileSetup();
    const { row } = renderBubble(baseMessage(), false);

    fireEvent.touchStart(row, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 260, clientY: 300 }] });
    act(() => {
      vi.advanceTimersByTime(600);
    });

    expect(screen.queryByRole("dialog", { name: "Message actions" })).toBeNull();
  });
});

describe("Message grouping and sender identification", () => {
  it("shows the sender name only on the first bubble of a group", () => {
    desktopSetup();
    const incoming = baseMessage({ senderId: "u2", sender: { id: "u2", username: "bravo", avatar: null } });

    const first = render(
      <DeviceProvider>
        <MessageBubble message={incoming} isOwn={false} showSender isFirstInGroup isLastInGroup {...defaultHandlers()} />
      </DeviceProvider>,
    );
    // Exact-text query: only the sender header is exactly "bravo" (the bubble
    // card's role button name flattens the whole content).
    expect(first.getByText("bravo")).toBeInTheDocument();
    cleanup();

    const continuation = render(
      <DeviceProvider>
        <MessageBubble
          message={incoming}
          isOwn={false}
          showSender
          isFirstInGroup={false}
          isLastInGroup={false}
          {...defaultHandlers()}
        />
      </DeviceProvider>,
    );
    expect(continuation.queryByText("bravo")).toBeNull();
  });
});

describe("previewTextOf (conversation list)", () => {
  const me = { id: "u1", username: "me", avatar: null };
  const other = { id: "u2", username: "bravo two words", avatar: null };

  it("attributes the sender in group previews and marks own messages You:", () => {
    const chat: Partial<Chat> = {
      id: "c1",
      isGroup: true,
      members: [me, other] as any,
    };

    const fromOther = { ...baseMessage({ senderId: "u2", sender: other as any, text: "standup in 5" }) };
    expect(previewTextOf({ ...chat, lastMessage: fromOther } as Chat, "u1")).toBe("bravo: standup in 5");

    const mine = { ...baseMessage({ senderId: "u1", sender: me as any, text: "on it" }) };
    expect(previewTextOf({ ...chat, lastMessage: mine } as Chat, "u1")).toBe("You: on it");
  });
});
