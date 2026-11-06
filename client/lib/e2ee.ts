import {
  ensureChatKey as ensureLocalChatKey,
  encryptMessage as encryptChatMessage,
  decryptMessage as decryptChatMessage,
  isEncryptionEnabled as isLocalEncryptionEnabled,
  setEncryptionEnabled as setLocalEncryptionEnabled,
} from "./crypto";

const STORAGE_KEY = "flopram_e2ee_keys";
const SESSION_KEY_PREFIX = "flopram_e2ee_session_";

interface E2EEKeyPair {
  publicKey: string;
  privateKey: string;
}

interface E2EESession {
  remoteUserId: string;
  sharedSecret: string;
  senderMsgNum: number;
  receiverMsgNum: number;
}

export interface E2EEBundle {
  identityKey: string;
  signedPreKey: { keyId: number; publicKey: string; signature: string };
  oneTimePreKey: { keyId: number; publicKey: string };
}

function getStoredKeys(): E2EEKeyPair | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function storeKeys(keys: E2EEKeyPair) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
}

function getSession(remoteUserId: string): E2EESession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY_PREFIX + remoteUserId);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function storeSession(session: E2EESession) {
  sessionStorage.setItem(SESSION_KEY_PREFIX + session.remoteUserId, JSON.stringify(session));
}

export function hasLocalKeys(): boolean {
  return getStoredKeys() !== null;
}

export async function ensureLocalKeys(): Promise<E2EEKeyPair> {
  const existing = getStoredKeys();
  if (existing) return existing;

  // Generate key pair using Web Crypto API
  const keyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveKey", "deriveBits"]
  );

  const pubRaw = await crypto.subtle.exportKey("raw", keyPair.publicKey);
  const privRaw = await crypto.subtle.exportKey("pkcs8", keyPair.privateKey);

  const pair: E2EEKeyPair = {
    publicKey: btoa(String.fromCharCode(...new Uint8Array(pubRaw))),
    privateKey: btoa(String.fromCharCode(...new Uint8Array(privRaw))),
  };

  storeKeys(pair);
  return pair;
}

export async function publishKeys(api: any): Promise<void> {
  const keys = await ensureLocalKeys();
  try {
    await api.post("/e2ee/keys/prekeys", {
      prekeys: [{ publicKey: keys.publicKey, privateKey: keys.privateKey }],
    });
  } catch (e) {
    // Key publishing failed (maybe already published) — ignore
  }
}

export async function fetchRemoteBundle(api: any, remoteUserId: string): Promise<E2EEBundle> {
  const res = await api.get(`/e2ee/keys/bundle/${remoteUserId}`);
  return res;
}

export async function establishSession(api: any, remoteUserId: string): Promise<void> {
  // Ask server to compute shared secret via ECDH
  await api.post(`/e2ee/shared-secret/${remoteUserId}`);

  // Also fetch session from server to cache locally
  const session = await api.get(`/e2ee/sessions/${remoteUserId}`);
  if (session && session.rootKey) {
    storeSession({
      remoteUserId,
      sharedSecret: session.rootKey,
      senderMsgNum: session.senderMessageNumber || 0,
      receiverMsgNum: session.receiverMessageNumber || 0,
    });
  }
}

export async function ensureChatKey(chatId: string): Promise<string> {
  return ensureLocalChatKey(chatId);
}

export function isEncryptionEnabled(chatId: string): boolean {
  return isLocalEncryptionEnabled(chatId);
}

export function setEncryptionEnabled(chatId: string, enabled: boolean): void {
  setLocalEncryptionEnabled(chatId, enabled);
}

export async function encryptMessage(arg1: any, arg2?: any, arg3?: any): Promise<{ ciphertext: string; iv: string; keyId: number } | string | null> {
  if (typeof arg1 === "string" && typeof arg2 === "string") {
    return encryptChatMessage(arg1, arg2);
  }

  const api = arg1;
  const remoteUserId = arg2 as string;
  const plaintext = arg3 as string;
  try {
    const res = await api.post("/e2ee/encrypt", { remoteUserId, plaintext });
    if (res.ciphertext) {
      const session = getSession(remoteUserId);
      if (session) {
        session.senderMsgNum = (res.keyId || 0) + 1;
        storeSession(session);
      }
      return { ciphertext: res.ciphertext, iv: res.iv, keyId: res.keyId };
    }
    return null;
  } catch (e) {
    console.error("Encrypt error:", e);
    return null;
  }
}

export async function decryptMessage(arg1: any, arg2?: any, arg3?: any, arg4?: any, arg5?: any): Promise<string | null> {
  if (typeof arg1 === "string" && typeof arg2 === "string") {
    return decryptChatMessage(arg1, arg2);
  }

  const api = arg1;
  const remoteUserId = arg2 as string;
  const ciphertext = arg3 as string;
  const iv = arg4 as string;
  const keyId = arg5 as number;
  try {
    const res = await api.post("/e2ee/decrypt", { remoteUserId, ciphertext, iv, keyId });
    return res.plaintext || null;
  } catch (e) {
    console.error("Decrypt error:", e);
    return null;
  }
}

export async function canEncrypt(api: any, remoteUserId: string): Promise<boolean> {
  try {
    const bundle = await api.get(`/e2ee/keys/bundle/${remoteUserId}`);
    return !!bundle.identityKey;
  } catch {
    return false;
  }
}

export function importPrivateKey(pkcs8B64: string): Promise<CryptoKey> {
  const binary = Uint8Array.from(atob(pkcs8B64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", binary, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
}

export function importPublicKey(rawB64: string): Promise<CryptoKey> {
  const binary = Uint8Array.from(atob(rawB64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("raw", binary, { name: "ECDH", namedCurve: "P-256" }, false, []);
}