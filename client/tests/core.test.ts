import { describe, it, expect, vi, beforeEach } from "vitest";
import { deriveDarkKey, generateEphemeralKey, encryptEphemeral, decryptEphemeral, setEphemeralKey, getEphemeralKey, wipeEphemeralKey } from "@/lib/crypto";

describe("Crypto Module", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  describe("deriveDarkKey", () => {
    it("should derive a 32-byte key from passphrase and salt", async () => {
      const passphrase = "test-passphrase";
      const salt = new Uint8Array(16).fill(1);
      const key = await deriveDarkKey(passphrase, salt);
      
      expect(key).toBeInstanceOf(Uint8Array);
      expect(key.length).toBe(32);
    });

    it("should produce different keys for different passphrases", async () => {
      const salt = new Uint8Array(16).fill(1);
      const key1 = await deriveDarkKey("pass1", salt);
      const key2 = await deriveDarkKey("pass2", salt);
      
      expect(key1).not.toEqual(key2);
    });

    it("should produce different keys for different salts", async () => {
      const salt1 = new Uint8Array(16).fill(1);
      const salt2 = new Uint8Array(16).fill(2);
      const key1 = await deriveDarkKey("same-pass", salt1);
      const key2 = await deriveDarkKey("same-pass", salt2);
      
      expect(key1).not.toEqual(key2);
    });

    it("should produce same key for same inputs", async () => {
      const salt = new Uint8Array(16).fill(1);
      const key1 = await deriveDarkKey("pass", salt);
      const key2 = await deriveDarkKey("pass", salt);
      
      expect(key1).toEqual(key2);
    });
  });

  describe("Ephemeral Key Management", () => {
    it("should generate, store, and retrieve ephemeral key", async () => {
      const key = generateEphemeralKey();
      expect(key).toBeInstanceOf(Uint8Array);
      expect(key.length).toBe(32);
      
      await setEphemeralKey("test-chat", key);
      const retrieved = getEphemeralKey("test-chat");
      expect(retrieved).toEqual(key);
    });

    it("should wipe ephemeral key", async () => {
      const key = generateEphemeralKey();
      await setEphemeralKey("test-chat", key);
      wipeEphemeralKey("test-chat");
      const retrieved = getEphemeralKey("test-chat");
      expect(retrieved).toBeNull();
    });
  });

  describe("encryptEphemeral / decryptEphemeral", () => {
    it("should encrypt and decrypt message correctly", async () => {
      const message = "Hello, World! 🔐";
      const key = generateEphemeralKey();
      
      const { ciphertext, iv, tag } = await encryptEphemeral(message, key);
      expect(ciphertext).toBeInstanceOf(Uint8Array);
      expect(iv).toBeInstanceOf(Uint8Array);
      expect(tag).toBeInstanceOf(Uint8Array);
      
      const decrypted = await decryptEphemeral({ ciphertext, iv, tag }, key);
      expect(decrypted).toBe(message);
    });

    it("should fail to decrypt with wrong key", async () => {
      const message = "Secret message";
      const key1 = generateEphemeralKey();
      const key2 = generateEphemeralKey();
      
      const { ciphertext, iv, tag } = await encryptEphemeral(message, key1);
      
      await expect(decryptEphemeral({ ciphertext, iv, tag }, key2)).rejects.toThrow();
    });

    it("should produce different ciphertext for same message with same key", async () => {
      const message = "Test";
      const key = generateEphemeralKey();
      
      const result1 = await encryptEphemeral(message, key);
      const result2 = await encryptEphemeral(message, key);
      
      expect(result1.ciphertext).not.toEqual(result2.ciphertext);
      expect(result1.iv).not.toEqual(result2.iv);
    });
  });
});

describe("Cache Module", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it("should export cache functions", () => {
    // This tests that the module exports correctly
    expect(typeof require("@/lib/cache").dedupedFetch).toBe("function");
    expect(typeof require("@/lib/cache").setCache).toBe("function");
    expect(typeof require("@/lib/cache").invalidate).toBe("function");
  });
});

describe("E2EE Module", () => {
  it("should export E2EE functions", () => {
    const e2ee = require("@/lib/e2ee");
    expect(typeof e2ee.ensureChatKey).toBe("function");
    expect(typeof e2ee.encryptMessage).toBe("function");
    expect(typeof e2ee.decryptMessage).toBe("function");
    expect(typeof e2ee.isEncryptionEnabled).toBe("function");
    expect(typeof e2ee.setEncryptionEnabled).toBe("function");
  });
});

describe("API Module", () => {
  it("should have authApi with required methods", () => {
    const api = require("@/lib/api");
    expect(typeof api.authApi.register).toBe("function");
    expect(typeof api.authApi.login).toBe("function");
    expect(typeof api.authApi.me).toBe("function");
  });

  it("should have messagesApi with required methods", () => {
    const api = require("@/lib/api");
    expect(typeof api.messagesApi.list).toBe("function");
    expect(typeof api.messagesApi.send).toBe("function");
    expect(typeof api.messagesApi.edit).toBe("function");
    expect(typeof api.messagesApi.delete).toBe("function");
  });

  it("should have chatsApi with required methods", () => {
    const api = require("@/lib/api");
    expect(typeof api.chatsApi.list).toBe("function");
    expect(typeof api.chatsApi.create).toBe("function");
    expect(typeof api.chatsApi.get).toBe("function");
  });
});