import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

/**
 * Realtime delivery regression tests.
 *
 * The fake socket below mimics the parts of the Socket.IO client that
 * useSocket relies on, and records how many *native* listeners are attached
 * per event. Before the fix, N components registering "receive-message"
 * produced N native listeners and every handler kept the closures from its
 * first render (frozen chat id).
 */
const { fakeSocket, listeners } = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: any[]) => void>>();
  const fakeSocket = {
    connected: true,
    on(event: string, handler: (...args: any[]) => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
      return fakeSocket;
    },
    off(event: string, handler: (...args: any[]) => void) {
      listeners.get(event)?.delete(handler);
      return fakeSocket;
    },
    emit: () => fakeSocket,
    disconnect: () => {},
  };
  return { fakeSocket, listeners };
});

vi.mock("@/lib/socket", () => ({
  getSocket: () => fakeSocket,
  disconnectSocket: () => {},
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ token: "test-token" }),
}));

import { useSocket } from "../hooks/useSocket";
import { useChat } from "../hooks/useChat";

function emit(event: string, payload?: any) {
  const set = listeners.get(event);
  if (!set) return;
  act(() => {
    for (const handler of Array.from(set)) handler(payload);
  });
}

function nativeListenerCount(event: string) {
  return listeners.get(event)?.size ?? 0;
}

describe("useSocket realtime delivery", () => {
  beforeEach(() => {
    // Every test unmounts its hooks; nothing may leak into the next test.
    expect(nativeListenerCount("receive-message")).toBe(0);
    vi.restoreAllMocks();
  });

  it("delivers to the handler holding the current state after a rerender", () => {
    const seen: string[] = [];
    const { rerender, unmount } = renderHook(
      ({ chatId }: { chatId: string }) => useSocket({ onMessage: () => seen.push(chatId) }),
      { initialProps: { chatId: "chat-1" } },
    );

    emit("receive-message", { id: "m1", chatId: "chat-1" });
    rerender({ chatId: "chat-2" });
    emit("receive-message", { id: "m2", chatId: "chat-2" });

    expect(seen).toEqual(["chat-1", "chat-2"]);
    unmount();
  });

  it("keeps one listener and the newest handler when switching conversations", () => {
    const seen: string[] = [];
    const { rerender, unmount } = renderHook(
      ({ chatId }: { chatId: string }) => useSocket({ onMessage: () => seen.push(chatId) }),
      { initialProps: { chatId: "chat-a" } },
    );

    rerender({ chatId: "chat-b" });
    rerender({ chatId: "chat-c" });

    expect(nativeListenerCount("receive-message")).toBe(1);
    emit("receive-message", { id: "m1" });
    // Three renders, one delivery, and it used the current conversation.
    expect(seen).toEqual(["chat-c"]);
    unmount();
  });

  it("fans one event out to every consumer exactly once", () => {
    const first = vi.fn();
    const second = vi.fn();

    const a = renderHook(() => useSocket({ onMessage: first }));
    const b = renderHook(() => useSocket({ onMessage: second }));

    // Two consumers, but only one native listener on the shared socket.
    expect(nativeListenerCount("receive-message")).toBe(1);

    emit("receive-message", { id: "m1" });

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    a.unmount();
    b.unmount();
  });

  it("removes the native listener when the last consumer unmounts", () => {
    const hook = renderHook(() => useSocket({ onMessage: vi.fn() }));
    expect(nativeListenerCount("receive-message")).toBe(1);

    hook.unmount();
    expect(nativeListenerCount("receive-message")).toBe(0);
  });

  it("keeps the listener alive while another consumer is still mounted", () => {
    const survivor = vi.fn();
    const a = renderHook(() => useSocket({ onMessage: vi.fn() }));
    const b = renderHook(() => useSocket({ onMessage: survivor }));

    a.unmount();
    expect(nativeListenerCount("receive-message")).toBe(1);

    emit("receive-message", { id: "m1" });
    expect(survivor).toHaveBeenCalledTimes(1);

    b.unmount();
    expect(nativeListenerCount("receive-message")).toBe(0);
  });

  it("does not duplicate a message that reaches state twice", () => {
    const { result } = renderHook(() => useChat());
    const message = {
      id: "message-1",
      text: "hello",
      chatId: "chat-1",
      senderId: "user-1",
      sender: { id: "user-1", username: "sender", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    // Two subscribers (page shell + ChatWindow) both forward the same event.
    act(() => {
      result.current.addMessage(message as any);
      result.current.addMessage(message as any);
    });

    expect(result.current.messages).toHaveLength(1);
  });

  it("a messages-read event updates matching messages without reopening the chat", () => {
    // Wiring mirrors app/chat/page.tsx: the page-level useSocket consumer
    // forwards the server broadcast into useChat state.
    const { result: chat } = renderHook(() => useChat());
    const { unmount } = renderHook(() =>
      useSocket({
        onMessagesRead: (data) =>
          chat.current.updateMessageRead(data.chatId, data.messageIds, data.userId),
      }),
    );

    const mkMsg = (id: string, chatId: string) => ({
      id,
      text: "msg " + id,
      chatId,
      senderId: "user-1",
      sender: { id: "user-1", username: "sender", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    });

    act(() => {
      chat.current.addMessage(mkMsg("m1", "chat-1") as any);
      chat.current.addMessage(mkMsg("m2", "chat-1") as any);
      chat.current.addMessage(mkMsg("m3", "chat-2") as any);
    });

    // Receiver reads m1 of chat-1 -> server persists and broadcasts.
    emit("messages-read", { chatId: "chat-1", userId: "user-2", messageIds: ["m1"] });
    emit("messages-read", { chatId: "chat-1", userId: "user-2", messageIds: ["m1"] });

    const readBy = (id: string) => JSON.parse(chat.current.messages.find((m) => m.id === id)!.readBy);
    expect(readBy("m1")).toEqual(["user-2"]); // real id, no duplication (c)
    expect(readBy("m2")).toEqual([]);         // not in messageIds (d)
    expect(readBy("m3")).toEqual([]);         // other chat (d)
    expect(JSON.stringify(readBy("m1"))).not.toContain('"read"');
    unmount();
  });
});
