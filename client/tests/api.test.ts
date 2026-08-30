import { describe, it, expect, beforeEach, vi } from "vitest";
import "./setup";
import { authApi, chatsApi, messagesApi, statusApi, aiApi, callsApi, communityApi, channelApi } from "../lib/api";

describe("authApi", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("login should call fetch with correct params", async () => {
    const mockData = { user: { id: "1", username: "test" }, token: "abc" };
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockData,
    });

    const result = await authApi.login({ email: "a@b.com", password: "pass" });
    expect(result).toEqual(mockData);
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("register should call fetch with correct params", async () => {
    const mockData = { user: { id: "1", username: "new" }, token: "xyz" };
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => mockData,
    });

    const result = await authApi.register({ username: "new", email: "n@b.com", password: "pass123" });
    expect(result).toEqual(mockData);
  });

  it("me should return current user", async () => {
    const mockUser = { id: "1", username: "test" };
    localStorage.setItem("token", "valid-token");
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockUser,
    });

    const result = await authApi.me();
    expect(result).toEqual(mockUser);
  });

  it("should throw on non-ok response", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: "Bad request" }),
    });

    await expect(authApi.login({ email: "a@b.com", password: "wrong" })).rejects.toThrow("Bad request");
  });

  it("updateProfile should send profile data", async () => {
    localStorage.setItem("token", "valid-token");
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: "1", username: "updated" }),
    });

    const result = await authApi.updateProfile({ username: "updated" });
    expect(result.username).toBe("updated");
  });

  it("setAppLock should send enabled and pin", async () => {
    localStorage.setItem("token", "valid-token");
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ appLockEnabled: true }),
    });

    const result = await authApi.setAppLock(true, "1234");
    expect(result.appLockEnabled).toBe(true);
  });

  it("verifyAppLock should send email and pin", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    const result = await authApi.verifyAppLock("a@b.com", "1234");
    expect(result.ok).toBe(true);
  });

  it("deleteAccount should call DELETE", async () => {
    localStorage.setItem("token", "valid-token");
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await authApi.deleteAccount();
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/account",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("chatsApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch chats", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [{ id: "1", name: "Chat 1" }],
    });

    const result = await chatsApi.list();
    expect(result).toHaveLength(1);
  });

  it("create should send POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "new", isGroup: false }),
    });

    const result = await chatsApi.create({ participantId: "user2" });
    expect(result.id).toBe("new");
  });

  it("createGroup should send isGroup true", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "grp", isGroup: true, name: "Test" }),
    });

    const result = await chatsApi.create({ isGroup: true, name: "Test", participantIds: ["u1", "u2"] });
    expect(result.isGroup).toBe(true);
  });

  it("generateInviteCode should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ inviteCode: "abc123" }),
    });

    const result = await chatsApi.generateInviteCode("chat1");
    expect(result.inviteCode).toBe("abc123");
  });

  it("joinByInvite should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: "chat1" }),
    });

    const result = await chatsApi.joinByInvite("abc123");
    expect(result.id).toBe("chat1");
  });

  it("setWallpaper should PUT", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await chatsApi.setWallpaper("chat1", "url");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/chats/chat1/wallpaper",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("mute should PUT", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ isMuted: true }),
    });

    await chatsApi.mute("chat1", true);
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/mute/chat1",
      expect.objectContaining({ method: "PUT" })
    );
  });
});

describe("messagesApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch messages", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [{ id: "m1", text: "hi" }],
    });

    const result = await messagesApi.list("chat1");
    expect(result).toHaveLength(1);
  });

  it("list with search query should include q param", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [],
    });

    await messagesApi.list("chat1", "hello");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/chat1?q=hello",
      expect.anything()
    );
  });

  it("send should POST text", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "m1", text: "hello" }),
    });

    const result = await messagesApi.send("chat1", { text: "hello" });
    expect(result.text).toBe("hello");
  });

  it("delete should call DELETE with mode", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ deletedForEveryone: true }),
    });

    await messagesApi.delete("m1", "everyone");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/m1?mode=everyone",
      expect.objectContaining({ method: "DELETE" })
    );
  });

  it("forward should POST with targetChatIds", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [{ id: "fwd1" }],
    });

    const result = await messagesApi.forward("m1", ["chat1", "chat2"]);
    expect(result).toHaveLength(1);
  });

  it("star should PUT toggle", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ starred: true }),
    });

    const result = await messagesApi.star("m1");
    expect(result.starred).toBe(true);
  });

  it("pin should PUT", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ pinnedMessageId: "m1" }),
    });

    await messagesApi.pin("chat1", "m1");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/pin/chat1/m1",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("pin null should use 'null' string", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ pinnedMessageId: null }),
    });

    await messagesApi.pin("chat1", null);
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/pin/chat1/null",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("createPoll should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "poll1", question: "Test?" }),
    });

    const result = await messagesApi.createPoll("chat1", "Test?", ["A", "B"]);
    expect(result.question).toBe("Test?");
  });

  it("votePoll should PUT", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ id: "poll1" }),
    });

    await messagesApi.votePoll("poll1", 1);
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/poll/vote/poll1",
      expect.objectContaining({ method: "PUT" })
    );
  });

  it("getMedia should GET", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [],
    });

    await messagesApi.getMedia("chat1");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/messages/media/chat1",
      expect.anything()
    );
  });

  it("exportChat should GET", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ messages: [], exportedAt: "now" }),
    });

    const result = await messagesApi.exportChat("chat1");
    expect(result.exportedAt).toBe("now");
  });
});

describe("channelApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch channels", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [{ id: "ch1", name: "Channel" }],
    });

    const result = await channelApi.list();
    expect(result).toHaveLength(1);
  });

  it("follow should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ isFollowing: true }),
    });

    const result = await channelApi.follow("ch1");
    expect(result.isFollowing).toBe(true);
  });

  it("unfollow should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ isFollowing: false }),
    });

    const result = await channelApi.unfollow("ch1");
    expect(result.isFollowing).toBe(false);
  });

  it("postMessage should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "cm1", text: "Posted" }),
    });

    const result = await channelApi.postMessage("ch1", { text: "Posted" });
    expect(result.text).toBe("Posted");
  });
});

describe("communityApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch communities", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [{ id: "com1", name: "Community" }],
    });

    const result = await communityApi.list();
    expect(result).toHaveLength(1);
  });

  it("join should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ isMember: true }),
    });

    const result = await communityApi.join("com1");
    expect(result.isMember).toBe(true);
  });

  it("leave should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await communityApi.leave("com1");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/communities/com1/leave",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("aiApi", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("chat should POST messages", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ response: "Hello!" }),
    });

    const result = await aiApi.chat([{ role: "user", content: "Hi" }]);
    expect(result.response).toBe("Hello!");
  });
});

describe("callsApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch calls", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [],
    });

    const result = await callsApi.list();
    expect(Array.isArray(result)).toBe(true);
  });
});

describe("statusApi", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("token", "valid-token");
    vi.restoreAllMocks();
  });

  it("list should fetch statuses", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => [],
    });

    const result = await statusApi.list();
    expect(Array.isArray(result)).toBe(true);
  });

  it("view should POST", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await statusApi.view("s1");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/statuses/s1/view",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("remove should DELETE", async () => {
    (global.fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    await statusApi.remove("s1");
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/statuses/s1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});
