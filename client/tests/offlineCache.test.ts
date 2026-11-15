import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  cacheChats,
  readCachedChats,
  cacheMessages,
  readCachedMessages,
  clearCachedUser,
  MESSAGE_CACHE_LIMIT,
} from "../lib/offlineCache";
import { Chat, Message } from "../lib/types";

/**
 * Offline read cache unit tests: per-user isolation, versioned keys,
 * message-tail capping, corruption tolerance and logout cleanup.
 * Uses the localStorage double from tests/setup.ts.
 */

function message(id: string): Message {
  return {
    id,
    text: `msg ${id}`,
    type: "text",
    senderId: "u1",
    chatId: "c1",
    sender: { id: "u1", username: "alice", avatar: null },
    readBy: "[]",
    createdAt: new Date("2026-01-01T00:00:00Z").toISOString(),
  } as Message;
}

function chat(id: string): Chat {
  return {
    id,
    name: `chat ${id}`,
    isGroup: false,
    members: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  } as unknown as Chat;
}

beforeEach(() => {
  localStorage.clear();
});

describe("offline cache", () => {
  it("round-trips chats and messages", () => {
    cacheChats("user-a", [chat("c1"), chat("c2")]);
    expect(readCachedChats("user-a")?.map((c) => c.id)).toEqual(["c1", "c2"]);

    cacheMessages("user-a", "c1", [message("m1"), message("m2")]);
    expect(readCachedMessages("user-a", "c1")?.map((m) => m.id)).toEqual(["m1", "m2"]);
  });

  it("isolates caches per user", () => {
    cacheChats("user-a", [chat("c1")]);
    cacheChats("user-b", [chat("c2")]);

    expect(readCachedChats("user-a")?.map((c) => c.id)).toEqual(["c1"]);
    expect(readCachedChats("user-b")?.map((c) => c.id)).toEqual(["c2"]);

    cacheMessages("user-a", "shared", [message("m-a")]);
    cacheMessages("user-b", "shared", [message("m-b")]);
    expect(readCachedMessages("user-a", "shared")?.[0].id).toBe("m-a");
    expect(readCachedMessages("user-b", "shared")?.[0].id).toBe("m-b");
  });

  it("returns null for unknown users, unknown chats and missing data", () => {
    expect(readCachedChats("nobody")).toBeNull();
    expect(readCachedMessages("nobody", "c1")).toBeNull();
    expect(readCachedChats(null)).toBeNull();
    expect(readCachedMessages(undefined, "c1")).toBeNull();
  });

  it("tolerates corrupt cache entries instead of throwing", () => {
    localStorage.setItem("flopram:offline:v1:user-a:chats", "{not json");
    expect(readCachedChats("user-a")).toBeNull();

    localStorage.setItem("flopram:offline:v1:user-a:messages:c1", '"wrong shape"');
    expect(readCachedMessages("user-a", "c1")).toBeNull();
  });

  it("caps stored conversations to the message tail", () => {
    const many = Array.from({ length: MESSAGE_CACHE_LIMIT + 25 }, (_, i) => message(`m${i}`));
    cacheMessages("user-a", "c1", many);

    const cached = readCachedMessages("user-a", "c1")!;
    expect(cached).toHaveLength(MESSAGE_CACHE_LIMIT);
    expect(cached[0].id).toBe("m25");
    expect(cached[cached.length - 1].id).toBe(`m${MESSAGE_CACHE_LIMIT + 24}`);
  });

  it("clears only the signed-out user's entries", () => {
    cacheChats("user-a", [chat("c1")]);
    cacheMessages("user-a", "c1", [message("m1")]);
    cacheChats("user-b", [chat("c2")]);

    clearCachedUser("user-a");

    expect(readCachedChats("user-a")).toBeNull();
    expect(readCachedMessages("user-a", "c1")).toBeNull();
    expect(readCachedChats("user-b")?.map((c) => c.id)).toEqual(["c2"]);
  });

  it("degrades to a no-op when storage writes fail (quota/disabled)", () => {
    const setItem = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => cacheChats("user-a", [chat("c1")])).not.toThrow();
    setItem.mockRestore();
    expect(readCachedChats("user-a")).toBeNull();
  });
});
