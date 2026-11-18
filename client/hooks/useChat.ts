"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Chat, Message, User } from "@/lib/types";
import { chatsApi, messagesApi } from "@/lib/api";
import {
  cacheChats,
  readCachedChats,
  cacheMessages,
  readCachedMessages,
} from "@/lib/offlineCache";
import { cacheThenNetwork } from "@/lib/cache";

export function useChat(userId?: string | null) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [loading, setLoading] = useState(true);
  /** Skip the very first chats write so hydration can't be overwritten by []. */
  const chatsWriteReady = useRef(false);

  // Offline-first hydration: as soon as the signed-in user is known, show the
  // last-known inbox from the local cache. This is what lets a cold launch
  // open with content instead of empty screens when the network is down.
  useEffect(() => {
    if (!userId) return;
    const cached = readCachedChats(userId);
    if (cached && cached.length > 0) {
      setChats((prev) => (prev.length > 0 ? prev : cached));
      setLoading(false);
    }
  }, [userId]);

  // Write-through: any chats state change (fetch, socket events, mutations)
  // is persisted, debounced, for the next cold start.
  useEffect(() => {
    if (!userId) return;
    if (!chatsWriteReady.current) {
      chatsWriteReady.current = true;
      return;
    }
    const t = setTimeout(() => cacheChats(userId, chats), 500);
    return () => clearTimeout(t);
  }, [chats, userId]);

  // Write-through for the open conversation (messages are only meaningful
  // for the active chat in this hook's state shape).
  useEffect(() => {
    if (!userId || !activeChat?.id) return;
    const chatId = activeChat.id;
    const t = setTimeout(() => cacheMessages(userId, chatId, messages), 400);
    return () => clearTimeout(t);
  }, [messages, activeChat?.id, userId]);

  const loadChats = useCallback(async () => {
    try {
      const data = await chatsApi.list();
      setChats(data);
      // Durable snapshot for offline launches.
      cacheChats(userId, data);
    } catch (err) {
      console.error("Failed to load chats", err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const loadUsers = useCallback(async () => {
    try {
      const data = await chatsApi.users();
      setUsers(data);
    } catch (err) {
      console.error("Failed to load users", err);
    }
  }, []);

  const loadMessages = useCallback(async (chatId: string) => {
    try {
      // Cache-then-network: paint the cached conversation instantly (via
      // selectChat, or the stale paint below), then ALWAYS resolve with
      // fresh server data. The old stale-while-revalidate path returned
      // stale rows whose revalidated result never reached React — history
      // appeared to "lag" until a full app refresh.
      const data = await cacheThenNetwork(
        `API:/messages/${chatId}`,
        () => messagesApi.list(chatId),
        (stale) => setMessages(stale),
      );
      if (Array.isArray(data)) {
        setMessages(data as any);
        cacheMessages(userId, chatId, data as any);
      }
    } catch (err) {
      console.error("Failed to load messages", err);
      // Offline fallback: keep the last-known conversation visible.
      const cached = readCachedMessages(userId, chatId);
      if (cached) setMessages(cached);
    }
  }, [userId]);

  const selectChat = useCallback(async (chat: Chat) => {
    setActiveChat(chat);
    // Show cached messages immediately when present; network refresh follows.
    const cached = readCachedMessages(userId, chat.id);
    if (cached) setMessages(cached);
    await loadMessages(chat.id);
  }, [loadMessages, userId]);

  const createChat = useCallback(async (participantId: string) => {
    // Optimistic: show temp chat instantly
    const tempId = `temp-${Date.now()}`;
    const optimistic: Chat = {
      id: tempId,
      name: null,
      isGroup: false,
      members: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any;
    setChats((prev) => [optimistic, ...prev]);
    try {
      const chat = await chatsApi.create({ participantId });
      setChats((prev) => {
        const exists = prev.find((c) => c.id === chat.id);
        const withoutTemp = prev.filter((c) => c.id !== tempId);
        return exists ? withoutTemp.map((c) => (c.id === chat.id ? chat : c)) : [chat, ...withoutTemp];
      });
      return chat;
    } catch (e) {
      setChats((prev) => prev.filter((c) => c.id !== tempId));
      throw e;
    }
  }, []);

  const createGroup = useCallback(async (name: string, participantIds: string[]) => {
    const tempId = `temp-${Date.now()}`;
    const optimistic: Chat = {
      id: tempId,
      name,
      isGroup: true,
      members: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as any;
    setChats((prev) => [optimistic, ...prev]);
    try {
      const chat = await chatsApi.create({ isGroup: true, name, participantIds });
      setChats((prev) => [chat, ...prev.filter((c) => c.id !== tempId)]);
      return chat;
    } catch (e) {
      setChats((prev) => prev.filter((c) => c.id !== tempId));
      throw e;
    }
  }, []);

  const updateGroup = useCallback(async (chatId: string, data: { name?: string; description?: string; avatar?: string; onlyAdminsSend?: boolean; onlyAdminsEdit?: boolean }) => {
    const chat = await chatsApi.updateGroup(chatId, data);
    setChats((prev) => prev.map((c) => (c.id === chatId ? chat : c)));
    if (activeChat?.id === chatId) setActiveChat(chat);
    return chat;
  }, [activeChat]);

  const updateMemberRole = useCallback(async (chatId: string, userId: string, role: string) => {
    const chat = await chatsApi.updateMemberRole(chatId, userId, role);
    setChats((prev) => prev.map((c) => (c.id === chatId ? chat : c)));
    if (activeChat?.id === chatId) setActiveChat(chat);
    return chat;
  }, [activeChat]);

  const addMembers = useCallback(async (chatId: string, userIds: string[]) => {
    const chat = await chatsApi.addMembers(chatId, userIds);
    setChats((prev) => prev.map((c) => (c.id === chatId ? chat : c)));
    if (activeChat?.id === chatId) setActiveChat(chat);
    return chat;
  }, [activeChat]);

  const removeMember = useCallback(async (chatId: string, userId: string) => {
    const result = await chatsApi.removeMember(chatId, userId);
    if (result.deleted) {
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChat?.id === chatId) setActiveChat(null);
    } else {
      setChats((prev) => prev.map((c) => (c.id === chatId ? result : c)));
      if (activeChat?.id === chatId) setActiveChat(result);
    }
    return result;
  }, [activeChat]);

  const leaveGroup = useCallback(async (chatId: string) => {
    const result = await chatsApi.leave(chatId);
    if (result.deleted) {
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChat?.id === chatId) setActiveChat(null);
    } else {
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChat?.id === chatId) setActiveChat(null);
    }
  }, [activeChat]);

  const deleteGroup = useCallback(async (chatId: string) => {
    await chatsApi.deleteGroup(chatId);
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChat?.id === chatId) setActiveChat(null);
  }, [activeChat]);

  const updateChatFromSocket = useCallback((chatId: string, chat: Chat) => {
    setChats((prev) => {
      const exists = prev.find((c) => c.id === chatId);
      return exists ? prev.map((c) => (c.id === chatId ? chat : c)) : [chat, ...prev];
    });
    if (activeChat?.id === chatId) setActiveChat(chat);
  }, [activeChat]);

  const removeChatFromState = useCallback((chatId: string) => {
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChat?.id === chatId) setActiveChat(null);
  }, [activeChat]);

  const addMessage = useCallback((message: Message) => {
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === message.id);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = { ...message, _sending: false };
        return next;
      }
      const sendingIdx = prev.findIndex((m) => m._sending && m.senderId === message.senderId && m.text === message.text && m.chatId === message.chatId);
      if (sendingIdx !== -1) {
        const next = [...prev];
        next[sendingIdx] = { ...message, _sending: false };
        return next;
      }
      return [...prev, message];
    });
    setChats((prev) =>
      prev.map((c) =>
        c.id === message.chatId ? { ...c, lastMessage: message } : c
      )
    );
  }, []);

  const updateMessageRead = useCallback((chatId: string, messageIds: string[], userId?: string) => {
    // userId is the authenticated reader's real id — either the local user
    // (marking messages read when opening a chat) or the reader named in the
    // server "messages-read" broadcast (sockets/index.ts). Appending a literal
    // placeholder broke read-state detection on reopen; ids make the check
    // truthy afterwards. Idempotent: a reader is never appended twice.
    if (!userId) return;
    setMessages((prev) =>
      prev.map((m) => {
        if (!messageIds.includes(m.id)) return m;
        let readers: string[];
        try {
          const parsed = JSON.parse(m.readBy || "[]");
          readers = Array.isArray(parsed) ? parsed : [];
        } catch {
          readers = [];
        }
        if (readers.includes(userId)) return m;
        return { ...m, readBy: JSON.stringify([...readers, userId]) };
      })
    );
  }, []);

  const updateMessageReaction = useCallback((message: Message) => {
    setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
  }, []);

  const addOptimisticMessage = useCallback((message: Message) => {
    setMessages((prev) => [...prev, { ...message, _sending: true }]);
  }, []);

  const failOptimisticMessage = useCallback((messageId: string) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, _sending: false, _failed: true } : m))
    );
  }, []);

  const removeMessage = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  const updateMessage = useCallback((message: Message) => {
    setMessages((prev) => prev.map((m) => (m.id === message.id ? message : m)));
    setChats((prev) =>
      prev.map((c) =>
        c.id === message.chatId ? { ...c, lastMessage: message } : c
      )
    );
  }, []);

  return {
    chats,
    users,
    messages,
    activeChat,
    loading,
    loadChats,
    loadUsers,
    loadMessages,
    selectChat,
    createChat,
    createGroup,
    updateGroup,
    updateMemberRole,
    addMembers,
    removeMember,
    leaveGroup,
    deleteGroup,
    updateChatFromSocket,
    removeChatFromState,
    addMessage,
    addOptimisticMessage,
    failOptimisticMessage,
    removeMessage,
    updateMessage,
    updateMessageRead,
    updateMessageReaction,
    setActiveChat,
    setChats,
  };
}
