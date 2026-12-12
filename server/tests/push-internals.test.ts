jest.mock("@prisma/client", () => ({
  PrismaClient: jest.fn(() => ({
    pushConfig: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    pushSubscription: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
    },
  })),
}));

jest.mock("web-push", () => ({
  __esModule: true,
  default: {
    setVapidDetails: jest.fn(),
    generateVAPIDKeys: jest.fn(),
    sendNotification: jest.fn(),
  },
}));

import { __pushInternals } from "../src/routes/push";

describe("web push subscription parsing", () => {
  test("removes message previews and sender/chat names from push payloads", () => {
    expect(__pushInternals.privacySafeNotification("Alice", "My secret message", {
      type: "message",
      senderName: "Alice",
      chatName: "Private chat",
    })).toEqual({
      title: "Flopram",
      body: "New message",
      senderName: "",
      chatName: "",
    });
  });

  test("preserves non-message notification text", () => {
    expect(__pushInternals.privacySafeNotification("Incoming call", "Video call", {
      type: "incoming_call",
      senderName: "Alice",
      chatName: "Call",
    })).toEqual({
      title: "Incoming call",
      body: "Video call",
      senderName: "Alice",
      chatName: "Call",
    });
  });

  test("normalizes browser base64url keys", () => {
    expect(__pushInternals.normalizeKey("abc+/def==")).toBe("abc-_def");
    expect(__pushInternals.normalizeKey("  shortened_key  ")).toBe("shortened_key");
  });

  test("converts legacy numeric byte arrays to base64url", () => {
    const key = __pushInternals.normalizeKey([1, 2, 3]);
    expect(key).toBe(Buffer.from([1, 2, 3]).toString("base64url"));
    expect(key).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test("rejects malformed key material", () => {
    expect(__pushInternals.normalizeKey(undefined)).toBeNull();
    expect(__pushInternals.normalizeKey("not a key!")).toBeNull();
    expect(__pushInternals.normalizeKey([])).toBeNull();
    expect(__pushInternals.normalizeKey([1, 999])).toBeNull();
    expect(__pushInternals.normalizeKey({ key: "value" })).toBeNull();
  });

  test("only accepts known browser push services", () => {
    expect(__pushInternals.isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(__pushInternals.isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(__pushInternals.isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(__pushInternals.isAllowedPushEndpoint("https://wns2-par02p.notify.windows.com/w/?token=abc")).toBe(true);
    expect(__pushInternals.isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(__pushInternals.isAllowedPushEndpoint("https://evil.example/fcm/send/abc")).toBe(false);
    expect(__pushInternals.isAllowedPushEndpoint("https://127.0.0.1/fcm/send/abc")).toBe(false);
  });

  test("requires endpoint and both encryption keys", () => {
    const base = {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dh: "p256dh-key",
      auth: "auth-key",
    };
    expect(__pushInternals.normalizeSubscription(base)).toEqual({
      endpoint: base.endpoint,
      p256dh: "p256dh-key",
      auth: "auth-key",
    });
    expect(__pushInternals.normalizeSubscription({ ...base, auth: "" })).toBeNull();
    expect(__pushInternals.normalizeSubscription({ ...base, endpoint: "https://evil.example/x" })).toBeNull();
  });
});
