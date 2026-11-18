"use client";

import { useEffect, useRef, useCallback } from "react";
import { Socket } from "socket.io-client";
import { getSocket } from "@/lib/socket";
import { Message } from "@/lib/types";
import { useAuth } from "./useAuth";

interface UseSocketOptions {
  onMessage?: (message: Message) => void;
  onTyping?: (data: { userId: string; username?: string; chatId: string }) => void;
  onStopTyping?: (data: { userId: string; chatId: string }) => void;
  onUserOnline?: (data: { userId: string }) => void;
  onUserOffline?: (data: { userId: string }) => void;
  onMessagesRead?: (data: { chatId: string; userId: string; messageIds: string[] }) => void;
  onIncomingCall?: (data: any) => void;
  onCallAccepted?: (data: any) => void;
  onIceCandidate?: (data: any) => void;
  onCallEnded?: (data: any) => void;
  onGroupUpdated?: (data: { chatId: string; chat: any; updatedBy: string }) => void;
  onAddedToGroup?: (data: { chatId: string; chat: any }) => void;
  onRemovedFromGroup?: (data: { chatId: string }) => void;
  onGroupDeleted?: (data: { chatId: string }) => void;
  onMessageDeleted?: (data: { chatId: string; messageId: string; message: Message; hiddenForMe?: boolean }) => void;
  onMessagePinned?: (data: { chatId: string; messageId: string | null }) => void;
  onMessageEdited?: (data: { chatId: string; message: Message }) => void;
  onPollCreated?: (data: { chatId: string; poll: any }) => void;
  onPollVoted?: (data: { chatId: string; pollId: string; poll: any }) => void;
  onSecurityAlert?: (data: { deviceName?: string; time?: string }) => void;
  onNudge?: (data: { senderId: string; sender?: { id: string; username: string; avatar?: string } | null; chatId: string }) => void;
  onMessageError?: (data: { error: string; chatId?: string }) => void;
  onCallUnavailable?: (data: { calleeId: string; chatId: string; callId?: string }) => void;
  onCallError?: (data: { error: string }) => void;
  onGroupCallPeers?: (data: { chatId: string; peers: { userId: string; username?: string; avatar?: string | null }[] }) => void;
  onGroupCallPeerJoined?: (data: { chatId: string; userId: string; username?: string; avatar?: string | null; type?: "voice" | "video" }) => void;
  onGroupCallPeerLeft?: (data: { chatId: string; userId: string }) => void;
  onGroupOffer?: (data: { chatId: string; fromUserId: string; signalData: any; type?: "voice" | "video" }) => void;
  onGroupAnswer?: (data: { chatId: string; fromUserId: string; signalData: any }) => void;
  onGroupIce?: (data: { chatId: string; fromUserId: string; candidate: any }) => void;
  onIncomingGroupCall?: (data: { chatId: string; type: "voice" | "video"; startedBy: string; username?: string }) => void;
  /** Transaction event pushed to its recipient (Stage 18). Additive:
   *  receivers must still refetch GET /notifications as authority. */
  onTxEvent?: (data: { id: string; kind: string; title: string }) => void;
}

type SocketHandler = (...args: any[]) => void;

/**
 * One socket, many consumers.
 *
 * Every component that calls useSocket subscribes to its events on the same
 * Socket.IO singleton (the /chat shell, ChatWindow, calls, polls, ...). The
 * old implementation registered a *new* native listener per consumer inside
 * an effect keyed only on [token], which meant:
 *   1. handlers kept the closures from the render that registered them, so
 *      `chat.id` / `activeChat` were frozen at the first render (messages
 *      silently stopped arriving after the first conversation), and
 *   2. a second consumer added a second native listener for the same event.
 *
 * This module keeps a single listener per event on the bound socket and fans
 * each event out to the currently subscribed handlers. The component-level
 * dispatcher reads the handler from a ref, so it always sees the latest
 * render's state and callbacks.
 */
const handlers = new Map<string, Set<SocketHandler>>();
const boundListeners = new Map<string, SocketHandler>();
let boundSocket: Socket | null = null;
let boundToken: string | null = null;

function dispatch(event: string, args: any[]) {
  const subscribers = handlers.get(event);
  if (!subscribers || subscribers.size === 0) return;
  // Snapshot: a handler may unsubscribe while the event is being delivered.
  for (const handler of Array.from(subscribers)) {
    try {
      handler(...args);
    } catch (err) {
      // One broken consumer must not stop the others from receiving.
      console.error(`[socket] "${event}" handler failed`, err);
    }
  }
}

function attachListener(event: string, socket: Socket) {
  if (boundListeners.has(event)) return;
  const listener: SocketHandler = (...args) => dispatch(event, args);
  boundListeners.set(event, listener);
  socket.on(event, listener);
}

function detachListener(event: string, socket: Socket) {
  const listener = boundListeners.get(event);
  if (!listener) return;
  socket.off(event, listener);
  boundListeners.delete(event);
}

/** Point the registry at the singleton for this token, rebinding if the
 *  account/token changed (getSocket() hands back a new socket in that case). */
function bindSocket(token: string): Socket {
  const socket = getSocket(token);
  if (boundSocket !== socket || boundToken !== token) {
    if (boundSocket) {
      for (const [event, listener] of boundListeners) {
        boundSocket.off(event, listener);
      }
    }
    boundListeners.clear();
    boundSocket = socket;
    boundToken = token;
    for (const event of handlers.keys()) attachListener(event, socket);
  }
  return socket;
}

function subscribe(socket: Socket, event: string, handler: SocketHandler): () => void {
  let subscribers = handlers.get(event);
  if (!subscribers) {
    subscribers = new Set();
    handlers.set(event, subscribers);
  }
  subscribers.add(handler);
  attachListener(event, socket);

  let active = true;
  return () => {
    if (!active) return;
    active = false;
    const set = handlers.get(event);
    if (set) {
      set.delete(handler);
      // Someone else still cares about this event: keep the listener.
      if (set.size > 0) return;
      handlers.delete(event);
    }
    if (boundSocket) detachListener(event, boundSocket);
  };
}

/** Handler option → Socket.IO event name. Keep in sync with UseSocketOptions. */
const EVENTS: ReadonlyArray<[keyof UseSocketOptions, string]> = [
  ["onMessage", "receive-message"],
  ["onTyping", "typing:start"],
  ["onStopTyping", "typing:stop"],
  ["onUserOnline", "user-online"],
  ["onUserOffline", "user-offline"],
  ["onMessagesRead", "messages-read"],
  ["onIncomingCall", "incoming-call"],
  ["onCallAccepted", "call-accepted"],
  ["onIceCandidate", "ice-candidate"],
  ["onCallEnded", "call-ended"],
  ["onGroupUpdated", "group-updated"],
  ["onAddedToGroup", "added-to-group"],
  ["onRemovedFromGroup", "removed-from-group"],
  ["onGroupDeleted", "group-deleted"],
  ["onMessageDeleted", "message-deleted"],
  ["onMessagePinned", "message-pinned"],
  ["onMessageEdited", "message:edited"],
  ["onPollCreated", "poll-created"],
  ["onPollVoted", "poll-voted"],
  ["onSecurityAlert", "security-alert"],
  ["onNudge", "nudge-received"],
  ["onMessageError", "message-error"],
  ["onCallUnavailable", "call-unavailable"],
  ["onCallError", "call-error"],
  ["onGroupCallPeers", "group-call-peers"],
  ["onGroupCallPeerJoined", "group-call-peer-joined"],
  ["onGroupCallPeerLeft", "group-call-peer-left"],
  ["onGroupOffer", "group-offer"],
  ["onGroupAnswer", "group-answer"],
  ["onGroupIce", "group-ice"],
  ["onIncomingGroupCall", "incoming-group-call"],
  ["onTxEvent", "tx-event"],
];

export function useSocket(options: UseSocketOptions = {}) {
  const { token } = useAuth();
  const socketRef = useRef<Socket | null>(null);

  // Latest callbacks/state, read at dispatch time instead of at subscription
  // time. Assigning during render is intentional: a socket event can arrive
  // between render and effect flush, and it must use the newest closure.
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!token) return;

    const socket = bindSocket(token);
    socketRef.current = socket;

    const unsubscribers = EVENTS.map(([key, event]) =>
      subscribe(socket, event, (...args: any[]) => {
        const handler = optionsRef.current[key] as SocketHandler | undefined;
        // Subscribe to every registered event, even if this consumer has no
        // handler for it right now — a later render that adds one must not
        // require re-binding the socket.
        if (handler) handler(...args);
      }),
    );

    // Only drop this consumer's handlers. The socket itself is a shared
    // singleton and is disconnected on logout (see useAuth), not whenever a
    // panel unmounts — ChatWindow unmounting used to kill the whole socket.
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
    };
  }, [token]);

  const joinChat = useCallback((chatId: string) => {
    socketRef.current?.emit("join-chat", chatId);
  }, []);

  const sendMessage = useCallback((data: {
    chatId: string;
    text: string;
    type?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    duration?: number;
    replyToId?: string;
    locationData?: string;
    contactData?: string;
  }) => {
    socketRef.current?.emit("send-message", data);
  }, []);

  // 4s: a half-open socket used to hold every send for 12s before the REST
  // fallback ran — the main "messages take forever to deliver" cause.
  // 4s is enough for the server to ack on any live connection.
  const SEND_ACK_TIMEOUT = 4000;

  const sendMessageAck = useCallback((data: {
    chatId: string;
    text: string;
    type?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    duration?: number;
    replyToId?: string;
    locationData?: string;
    contactData?: string;
  }): Promise<{ ok: boolean; message?: Message; error?: string }> => {
    return new Promise((resolve) => {
      const sock = socketRef.current;
      if (!sock || !sock.connected) {
        resolve({ ok: false, error: "Not connected. Check your connection and try again." });
        return;
      }
      let settled = false;
      const done = (res: { ok: boolean; message?: Message; error?: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };
      const timer = setTimeout(() => done({ ok: false, error: "Send timed out. Tap to retry." }), SEND_ACK_TIMEOUT);
      try {
        const emitter: any = typeof (sock as any).timeout === "function"
          ? (sock as any).timeout(SEND_ACK_TIMEOUT)
          : sock;
        emitter.emit("send-message", data, (err: any, res?: { ok: boolean; message?: Message; error?: string }) => {
          if (err) done({ ok: false, error: "Send timed out. Tap to retry." });
          else done(res || { ok: false, error: "No acknowledgement from server." });
        });
      } catch {
        done({ ok: false, error: "Failed to send message." });
      }
    });
  }, []);

  const emitTyping = useCallback((chatId: string, username: string) => {
    socketRef.current?.emit("typing:start", { chatId, username });
  }, []);

  const emitStopTyping = useCallback((chatId: string) => {
    socketRef.current?.emit("typing:stop", { chatId });
  }, []);

  const emitReadMessages = useCallback((chatId: string, messageIds: string[]) => {
    socketRef.current?.emit("read-messages", { chatId, messageIds });
  }, []);

  const emitGroupUpdated = useCallback((chatId: string, chat: any) => {
    socketRef.current?.emit("group-updated", { chatId, chat });
  }, []);

  const emitMembersAdded = useCallback((chatId: string, chat: any, addedUserIds: string[]) => {
    socketRef.current?.emit("members-added", { chatId, chat, addedUserIds });
  }, []);

  const emitMembersRemoved = useCallback((chatId: string, chat: any, removedUserIds: string[]) => {
    socketRef.current?.emit("members-removed", { chatId, chat, removedUserIds });
  }, []);

  const emitMemberLeft = useCallback((chatId: string, chat: any, deleted?: boolean) => {
    socketRef.current?.emit("member-left", { chatId, chat, deleted });
  }, []);

  const emitDeleteMessage = useCallback((chatId: string, messageId: string, mode: "everyone" | "me") => {
    socketRef.current?.emit("delete-message", { chatId, messageId, mode });
  }, []);

  const emitMessageEdit = useCallback((messageId: string, chatId: string, text: string) => {
    socketRef.current?.emit("message:edit", { messageId, chatId, text });
  }, []);

  const emitPinMessage = useCallback((chatId: string, messageId: string | null) => {
    socketRef.current?.emit("pin-message", { chatId, messageId });
  }, []);

  const emitPollCreated = useCallback((chatId: string, poll: any) => {
    socketRef.current?.emit("poll-created", { chatId, poll });
  }, []);

  const emitPollVoted = useCallback((chatId: string, pollId: string, poll: any) => {
    socketRef.current?.emit("poll-voted", { chatId, pollId, poll });
  }, []);

  const callUser = useCallback((data: any) => {
    socketRef.current?.emit("call-user", data);
  }, []);

  const acceptCall = useCallback((data: any) => {
    socketRef.current?.emit("accept-call", data);
  }, []);

  const sendIceCandidate = useCallback((data: any) => {
    socketRef.current?.emit("ice-candidate", data);
  }, []);

  const endCall = useCallback((data: any) => {
    socketRef.current?.emit("end-call", data);
  }, []);

  const joinGroupCall = useCallback((chatId: string, type: "voice" | "video") => {
    socketRef.current?.emit("join-group-call", { chatId, type });
  }, []);

  const leaveGroupCall = useCallback((chatId: string) => {
    socketRef.current?.emit("leave-group-call", { chatId });
  }, []);

  const emitGroupOffer = useCallback((chatId: string, targetUserId: string, signalData: any, type: "voice" | "video") => {
    socketRef.current?.emit("group-offer", { chatId, targetUserId, signalData, type });
  }, []);

  const emitGroupAnswer = useCallback((chatId: string, targetUserId: string, signalData: any) => {
    socketRef.current?.emit("group-answer", { chatId, targetUserId, signalData });
  }, []);

  const emitGroupIce = useCallback((chatId: string, targetUserId: string, candidate: any) => {
    socketRef.current?.emit("group-ice", { chatId, targetUserId, candidate });
  }, []);

  return {
    socket: socketRef.current,
    joinChat,
    sendMessage,
    emitTyping,
    emitStopTyping,
    emitReadMessages,
    emitGroupUpdated,
    emitMembersAdded,
    emitMembersRemoved,
    emitMemberLeft,
    emitDeleteMessage,
    emitMessageEdit,
    emitPinMessage,
    emitPollCreated,
    emitPollVoted,
    callUser,
    acceptCall,
    sendIceCandidate,
    endCall,
    sendMessageAck,
    joinGroupCall,
    leaveGroupCall,
    emitGroupOffer,
    emitGroupAnswer,
    emitGroupIce,
  };
}
