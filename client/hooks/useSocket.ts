"use client";

import { useEffect, useRef, useCallback } from "react";
import { Socket } from "socket.io-client";
import { getSocket, disconnectSocket } from "@/lib/socket";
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
  onMessageDeleted?: (data: { chatId: string; messageId: string; message: Message }) => void;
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

export function useSocket(options: UseSocketOptions = {}) {
  const { token } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const handlersRef = useRef<{ event: string; handler: (...args: any[]) => void }[]>([]);

  useEffect(() => {
    if (!token) return;

    const socket = getSocket(token);
    socketRef.current = socket;

    const register = (event: string, handler: (...args: any[]) => void) => {
      socket.on(event, handler);
      handlersRef.current.push({ event, handler });
    };

    if (options.onMessage) register("receive-message", options.onMessage);
    if (options.onTyping) register("typing:start", options.onTyping);
    if (options.onStopTyping) register("typing:stop", options.onStopTyping);
    if (options.onUserOnline) register("user-online", options.onUserOnline);
    if (options.onUserOffline) register("user-offline", options.onUserOffline);
    if (options.onMessagesRead) register("messages-read", options.onMessagesRead);
    if (options.onIncomingCall) register("incoming-call", options.onIncomingCall);
    if (options.onCallAccepted) register("call-accepted", options.onCallAccepted);
    if (options.onIceCandidate) register("ice-candidate", options.onIceCandidate);
    if (options.onCallEnded) register("call-ended", options.onCallEnded);
    if (options.onGroupUpdated) register("group-updated", options.onGroupUpdated);
    if (options.onAddedToGroup) register("added-to-group", options.onAddedToGroup);
    if (options.onRemovedFromGroup) register("removed-from-group", options.onRemovedFromGroup);
    if (options.onGroupDeleted) register("group-deleted", options.onGroupDeleted);
    if (options.onMessageDeleted) register("message-deleted", options.onMessageDeleted);
    if (options.onMessagePinned) register("message-pinned", options.onMessagePinned);
    if (options.onMessageEdited) register("message:edited", options.onMessageEdited);
    if (options.onPollCreated) register("poll-created", options.onPollCreated);
    if (options.onPollVoted) register("poll-voted", options.onPollVoted);
    if (options.onSecurityAlert) register("security-alert", options.onSecurityAlert);
    if (options.onNudge) register("nudge-received", options.onNudge);
    if (options.onMessageError) register("message-error", options.onMessageError);
    if (options.onCallUnavailable) register("call-unavailable", options.onCallUnavailable);
    if (options.onCallError) register("call-error", options.onCallError);
    if (options.onGroupCallPeers) register("group-call-peers", options.onGroupCallPeers);
    if (options.onGroupCallPeerJoined) register("group-call-peer-joined", options.onGroupCallPeerJoined);
    if (options.onGroupCallPeerLeft) register("group-call-peer-left", options.onGroupCallPeerLeft);
    if (options.onGroupOffer) register("group-offer", options.onGroupOffer);
    if (options.onGroupAnswer) register("group-answer", options.onGroupAnswer);
    if (options.onGroupIce) register("group-ice", options.onGroupIce);
    if (options.onIncomingGroupCall) register("incoming-group-call", options.onIncomingGroupCall);
    if (options.onTxEvent) register("tx-event", options.onTxEvent);

    return () => {
      for (const { event, handler } of handlersRef.current) {
        socket.off(event, handler);
      }
      handlersRef.current = [];
    };
  }, [token]);

  useEffect(() => {
    return () => { disconnectSocket(); };
  }, []);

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

  const SEND_ACK_TIMEOUT = 12000;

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
