import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useChat } from "../hooks/useChat";

describe("useChat hook", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("should initialize with empty state", () => {
    const { result } = renderHook(() => useChat());

    expect(result.current.loading).toBe(true);
    expect(result.current.chats).toEqual([]);
    expect(result.current.messages).toEqual([]);
    expect(result.current.activeChat).toBeNull();
  });

  it("loadChats should populate chats", async () => {
    const mockChats = [
      { id: "c1", name: "Chat 1", members: [], lastMessage: null },
      { id: "c2", name: "Chat 2", members: [], lastMessage: null },
    ];

    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => mockChats,
    });

    const { result } = renderHook(() => useChat());

    await act(async () => {
      await result.current.loadChats();
    });

    await waitFor(() => expect(result.current.chats).toHaveLength(2));
    expect(result.current.loading).toBe(false);
  });

  it("addMessage should append message to list", async () => {
    const { result } = renderHook(() => useChat());

    const msg = {
      id: "m1",
      text: "Hello",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addMessage(msg as any);
    });

    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].text).toBe("Hello");
  });

  it("addMessage should update chat's lastMessage", async () => {
    const { result } = renderHook(() => useChat());

    act(() => {
      (result as any).current.setChats([
        { id: "c1", name: "Chat 1", lastMessage: null },
      ]);
    });

    const msg = {
      id: "m1",
      text: "Hello",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addMessage(msg as any);
    });

    const chat = result.current.chats.find((c) => c.id === "c1");
    expect(chat?.lastMessage?.text).toBe("Hello");
  });

  it("addOptimisticMessage should add with _sending flag", async () => {
    const { result } = renderHook(() => useChat());

    const msg = {
      id: "temp-1",
      text: "Optimistic",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addOptimisticMessage(msg as any);
    });

    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0]._sending).toBe(true);
  });

  it("updateMessage should replace existing message", async () => {
    const { result } = renderHook(() => useChat());

    const msg = {
      id: "m1",
      text: "Original",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addMessage(msg as any);
    });

    const updated = { ...msg, text: "Updated" };

    act(() => {
      result.current.updateMessage(updated as any);
    });

    expect(result.current.messages[0].text).toBe("Updated");
  });

  it("updateMessageRead should update readBy", async () => {
    const { result } = renderHook(() => useChat());

    const msg = {
      id: "m1",
      text: "Read me",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addMessage(msg as any);
    });

    act(() => {
      result.current.updateMessageRead("c1", ["m1"]);
    });

    const readBy = JSON.parse(result.current.messages[0].readBy);
    expect(readBy).toContain("read");
  });

  it("updateMessageReaction should replace message", async () => {
    const { result } = renderHook(() => useChat());

    const msg = {
      id: "m1",
      text: "React",
      chatId: "c1",
      senderId: "u1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      reactions: "{}",
      createdAt: new Date().toISOString(),
    };

    act(() => {
      result.current.addMessage(msg as any);
    });

    const withReaction = { ...msg, reactions: JSON.stringify({ u1: "👍" }) };

    act(() => {
      result.current.updateMessageReaction(withReaction as any);
    });

    expect(result.current.messages[0].reactions).toContain("👍");
  });

  it("selectChat should set activeChat and load messages", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: "m1", text: "Hi" }],
    });

    const { result } = renderHook(() => useChat());

    const chat = { id: "c1", name: "Test", members: [], lastMessage: null } as any;

    await act(async () => {
      await result.current.selectChat(chat);
    });

    expect(result.current.activeChat?.id).toBe("c1");
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
  });

  it("removeChatFromState should remove chat", async () => {
    const { result } = renderHook(() => useChat());

    act(() => {
      (result as any).current.setChats([
        { id: "c1", name: "Chat 1" },
        { id: "c2", name: "Chat 2" },
      ]);
    });

    act(() => {
      result.current.removeChatFromState("c1");
    });

    expect(result.current.chats).toHaveLength(1);
    expect(result.current.chats[0].id).toBe("c2");
  });

  it("updateChatFromSocket should update or add chat", async () => {
    const { result } = renderHook(() => useChat());

    act(() => {
      (result as any).current.setChats([
        { id: "c1", name: "Old Name" },
      ]);
    });

    const updatedChat = { id: "c1", name: "New Name", members: [], lastMessage: null } as any;

    act(() => {
      result.current.updateChatFromSocket("c1", updatedChat);
    });

    expect(result.current.chats[0].name).toBe("New Name");
  });

  it("updateChatFromSocket should add new chat if not exists", async () => {
    const { result } = renderHook(() => useChat());

    const newChat = { id: "c2", name: "New", members: [], lastMessage: null } as any;

    act(() => {
      result.current.updateChatFromSocket("c2", newChat);
    });

    expect(result.current.chats).toHaveLength(1);
    expect(result.current.chats[0].id).toBe("c2");
  });
});
