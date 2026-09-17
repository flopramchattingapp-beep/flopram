import { describe, it, expect } from "vitest";
import { formatDateTime, paymentStatusLabel } from "../lib/types";
import type {
  User,
  Chat,
  Message,
  Poll,
  Call,
  Status,
  Community,
  Channel,
  ChannelMessage,
  ChatMember,
  PollVote,
  StatusGroup,
  CommunityMember,
  CommunityGroup,
} from "../lib/types";

describe("Type definitions", () => {
  it("User type should match expected shape", () => {
    const user: User = {
      id: "1",
      username: "test",
      email: "test@example.com",
      avatar: null,
      online: true,
    };
    expect(user.id).toBe("1");
    expect(user.online).toBe(true);
  });

  it("User with all optional fields", () => {
    const user: User = {
      id: "1",
      username: "test",
      email: "test@example.com",
      avatar: "https://avatar.url",
      phone: "+1234567890",
      online: false,
      lastSeen: "2024-01-01T00:00:00Z",
      twoFactorEnabled: true,
      recoveryEmail: "recovery@test.com",
      showReadReceipts: false,
      theme: "light",
      lastSeenVisibility: "contacts",
      profilePicVisibility: "everyone",
      aboutVisibility: "nobody",
      statusVisibility: "contacts",
      defaultDisappearingDuration: 7,
      groupsVisibility: "everyone",
      blockedUsers: "[]",
      appLockEnabled: true,
      protectIpInCalls: true,
      linkPreviewsDisabled: false,
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(user.twoFactorEnabled).toBe(true);
    expect(user.appLockEnabled).toBe(true);
  });

  it("Chat type should match expected shape", () => {
    const chat: Chat = {
      id: "1",
      name: "Group Chat",
      description: "A test group",
      isGroup: true,
      avatar: null,
      createdBy: "u1",
      wallpaper: null,
      inviteCode: "abc123",
      pinnedMessageId: null,
      disappearingMessagesDuration: 7,
      members: [],
      lastMessage: null,
      pinnedMessage: undefined,
      unreadCount: 0,
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(chat.isGroup).toBe(true);
    expect(chat.members).toEqual([]);
  });

  it("Message type should match expected shape", () => {
    const msg: Message = {
      id: "1",
      text: "Hello",
      type: "text",
      fileUrl: null,
      fileName: null,
      fileSize: null,
      duration: null,
      reactions: "{}",
      senderId: "u1",
      chatId: "c1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(msg.type).toBe("text");
  });

  it("Message with optional fields", () => {
    const msg: Message = {
      id: "1",
      text: "Hello",
      type: "text",
      fileUrl: null,
      fileName: null,
      fileSize: null,
      duration: null,
      reactions: "{}",
      locationData: JSON.stringify({ lat: 40.7128, lng: -74.006 }),
      contactData: JSON.stringify({ name: "John", phone: "+123" }),
      linkPreview: "https://example.com",
      senderId: "u1",
      chatId: "c1",
      deletedForEveryone: false,
      replyToId: "m0",
      replyTo: { id: "m0", text: "Original", sender: { id: "u2", username: "other" } },
      forwardedFromId: "u3",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(msg.replyToId).toBe("m0");
    expect(msg.deletedForEveryone).toBe(false);
  });

  it("Message with _sending flag", () => {
    const msg: Message = {
      id: "temp-1",
      text: "Sending",
      type: "text",
      fileUrl: null,
      fileName: null,
      fileSize: null,
      duration: null,
      reactions: null,
      senderId: "u1",
      chatId: "c1",
      sender: { id: "u1", username: "test", avatar: null },
      readBy: "[]",
      createdAt: "2024-01-01T00:00:00Z",
      _sending: true,
    };
    expect(msg._sending).toBe(true);
  });

  it("Poll type", () => {
    const poll: Poll = {
      id: "1",
      question: "Favorite color?",
      options: JSON.stringify(["Red", "Blue"]),
      chatId: "c1",
      votes: [],
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(poll.question).toBe("Favorite color?");
  });

  it("PollVote type", () => {
    const vote: PollVote = {
      id: "1",
      pollId: "p1",
      userId: "u1",
      optionIndex: 0,
      user: { id: "u1", username: "voter" },
    };
    expect(vote.optionIndex).toBe(0);
  });

  it("Call type", () => {
    const call: Call = {
      id: "1",
      type: "video",
      status: "answered",
      duration: 120,
      callerId: "u1",
      calleeId: "u2",
      chatId: "c1",
      caller: { id: "u1", username: "caller", avatar: null },
      callee: { id: "u2", username: "callee", avatar: null },
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(call.type).toBe("video");
    expect(call.status).toBe("answered");
  });

  it("Call missed type", () => {
    const call: Call = {
      id: "2",
      type: "voice",
      status: "missed",
      duration: null,
      callerId: "u1",
      calleeId: "u2",
      chatId: "c1",
      caller: { id: "u1", username: "caller", avatar: null },
      callee: { id: "u2", username: "callee", avatar: null },
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(call.status).toBe("missed");
  });

  it("Status type", () => {
    const status: Status = {
      id: "1",
      text: "Hello status",
      mediaUrl: null,
      mediaType: null,
      backgroundColor: "#000",
      userId: "u1",
      user: { id: "u1", username: "poster", avatar: null },
      expiresAt: "2024-01-02T00:00:00Z",
      createdAt: "2024-01-01T00:00:00Z",
      viewed: false,
    };
    expect(status.viewed).toBe(false);
  });

  it("StatusGroup type", () => {
    const group: StatusGroup = {
      userId: "u1",
      user: { id: "u1", username: "poster", avatar: null },
      statuses: [],
      allViewed: false,
    };
    expect(group.allViewed).toBe(false);
  });

  it("Community type", () => {
    const community: Community = {
      id: "1",
      name: "My Community",
      description: "A test community",
      avatar: null,
      creatorId: "u1",
      members: [],
      groups: [],
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(community.name).toBe("My Community");
  });

  it("CommunityMember type", () => {
    const member: CommunityMember = {
      id: "1",
      communityId: "com1",
      userId: "u1",
      role: "admin",
      user: { id: "u1", username: "admin", avatar: null },
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(member.role).toBe("admin");
  });

  it("CommunityGroup type", () => {
    const cg: CommunityGroup = {
      id: "1",
      communityId: "com1",
      chatId: "c1",
      chat: {} as Chat,
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(cg.communityId).toBe("com1");
  });

  it("Channel type", () => {
    const channel: Channel = {
      id: "1",
      name: "My Channel",
      description: "A broadcast channel",
      avatar: null,
      creatorId: "u1",
      creator: { id: "u1", username: "admin", avatar: null },
      isFollowing: true,
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(channel.isFollowing).toBe(true);
  });

  it("ChannelMessage type", () => {
    const msg: ChannelMessage = {
      id: "1",
      text: "Channel post",
      type: "text",
      fileUrl: null,
      fileName: null,
      channelId: "ch1",
      reactions: "{}",
      createdAt: "2024-01-01T00:00:00Z",
    };
    expect(msg.channelId).toBe("ch1");
  });

  it("ChatMember type", () => {
    const member: ChatMember = {
      id: "1",
      username: "member",
      email: "m@example.com",
      avatar: null,
      online: true,
      role: "admin",
      isMuted: false,
    };
    expect(member.role).toBe("admin");
    expect(member.isMuted).toBe(false);
  });
});

describe("formatDateTime", () => {
  it("formats persisted timestamps without fabricating", () => {
    const out = formatDateTime("2026-01-02T10:30:00.000Z");
    expect(out).toContain("2026");
    expect(out).toContain("Jan");
  });

  it("returns empty for missing or malformed input, never throws", () => {
    expect(formatDateTime(null)).toBe("");
    expect(formatDateTime(undefined)).toBe("");
    expect(formatDateTime("")).toBe("");
    expect(formatDateTime("not-a-date")).toBe("");
  });
});

describe("paymentStatusLabel", () => {
  it("labels authoritative states and nulls everything else", () => {
    expect(paymentStatusLabel("SUCCEEDED")).toBe("Succeeded");
    expect(paymentStatusLabel("PENDING")).toBe("Pending");
    expect(paymentStatusLabel("INITIATED")).toBe("Started");
    expect(paymentStatusLabel("FAILED")).toBe("Failed");
    expect(paymentStatusLabel("CANCELLED")).toBe("Cancelled");
    expect(paymentStatusLabel("EXPIRED")).toBe("Expired");
    expect(paymentStatusLabel(null)).toBeNull();
    expect(paymentStatusLabel("PAID")).toBeNull();
    expect(paymentStatusLabel("REFUNDED")).toBeNull();
  });
});
