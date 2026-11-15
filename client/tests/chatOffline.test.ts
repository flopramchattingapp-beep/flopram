import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChat } from "../hooks/useChat";
import { cacheChats, readCachedChats, cacheMessages } from "../lib/offlineCache";

/**
 * Offline-first behavior of useChat (Tier 1): cached chats/messages are
 * shown when the network is unavailable, and successful fetches refresh
 * the cache. Network failures are injected through the global fetch mock,
 * exercising the real api layer like the other useChat tests.
 */

const cachedChat = {
  id: "c1",
  name: "Cached chat",
  isGroup: false,
  members: [],
  lastMessage: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as any;

const cachedMessage = {
  id: "m1",
  text: "cached hello",
  type: "text",
  chatId: "c1",
  senderId: "u2",
  sender: { id: "u2", username: "maya", avatar: null },
  readBy: "[]",
  createdAt: "2026-01-01T00:00:00.000Z",
} as any;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("useChat offline reads", () => {
  it("hydrates the inbox from cache when the network is unavailable", async () => {
    cacheChats("u1", [cachedChat]);
    (global.fetch as any).mockRejectedValue(new TypeError("Failed to fetch"));

    const { result } = renderHook(() => useChat("u1"));

    await waitFor(() => expect(result.current.chats.map((c) => c.id)).toEqual(["c1"]));
    expect(result.current.loading).toBe(false);
  });

  it("opens a chat with cached messages when the message fetch fails", async () => {
    cacheChats("u1", [cachedChat]);
    cacheMessages("u1", "c1", [cachedMessage]);
    (global.fetch as any).mockRejectedValue(new TypeError("Failed to fetch"));

    const { result } = renderHook(() => useChat("u1"));

    await act(async () => {
      await result.current.selectChat(cachedChat);
    });

    await waitFor(() => expect(result.current.messages.map((m) => m.id)).toEqual(["m1"]));
    expect(result.current.activeChat?.id).toBe("c1");
  });

  it("writes successful chat fetches through to the cache", async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [{ ...cachedChat, name: "Fresh name" }],
      headers: new Headers(),
    });

    const { result } = renderHook(() => useChat("u1"));

    await act(async () => {
      await result.current.loadChats();
    });

    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    expect(readCachedChats("u1")?.[0]?.name).toBe("Fresh name");
  });

  it("never reads or writes cache without an authenticated user id", async () => {
    cacheChats("u1", [cachedChat]);
    (global.fetch as any).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [{ ...cachedChat, name: "Anonymous fetch" }],
      headers: new Headers(),
    });

    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.loadChats();
    });

    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    // Cache entry for u1 is untouched; nothing was hydrated into the hook.
    expect(readCachedChats("u1")?.[0]?.name).toBe("Cached chat");
  });
});
