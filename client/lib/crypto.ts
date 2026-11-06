const ALGORITHM = "AES-GCM";
const KEY_LENGTH = 256;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function base64ToBytes(base64: string): Uint8Array {
  return new Uint8Array(base64ToArrayBuffer(base64));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function toUint8Array(value: Uint8Array | ArrayBuffer | string | null | undefined): Uint8Array {
  if (value == null) return new Uint8Array();
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return new Uint8Array();
    try {
      const binary = atob(trimmed);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
      return out;
    } catch {
      return new TextEncoder().encode(trimmed);
    }
  }
  return new Uint8Array(value as any);
}

async function importKey(rawKey: string | Uint8Array): Promise<CryptoKey> {
  const keyData = toUint8Array(rawKey);
  return crypto.subtle.importKey("raw", toArrayBuffer(keyData), { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
}

export async function generateChatKey(): Promise<string> {
  const key = await crypto.subtle.generateKey({ name: ALGORITHM, length: KEY_LENGTH }, true, ["encrypt", "decrypt"]);
  const exported = await crypto.subtle.exportKey("raw", key);
  return arrayBufferToBase64(exported);
}

export async function encryptMessage(plaintext: string, chatKey: string): Promise<string> {
  const key = await importKey(chatKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const ciphertext = await crypto.subtle.encrypt({ name: ALGORITHM, iv: toArrayBuffer(iv) }, key, toArrayBuffer(encoded));
  const combined = new Uint8Array(iv.length + new Uint8Array(ciphertext).length);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return bytesToBase64(combined);
}

export async function decryptMessage(ciphertext: string, chatKey: string): Promise<string> {
  try {
    const key = await importKey(chatKey);
    const data = base64ToBytes(ciphertext);
    const iv = data.slice(0, 12);
    const encrypted = data.slice(12);
    const decrypted = await crypto.subtle.decrypt({ name: ALGORITHM, iv: toArrayBuffer(iv) }, key, toArrayBuffer(encrypted));
    return new TextDecoder().decode(decrypted);
  } catch {
    return "[encrypted message]";
  }
}

const STORAGE_PREFIX = "flopram_chat_key_";

export function getChatKey(chatId: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(STORAGE_PREFIX + chatId);
}

export function setChatKey(chatId: string, key: string): void {
  localStorage.setItem(STORAGE_PREFIX + chatId, key);
}

export async function ensureChatKey(chatId: string): Promise<string> {
  const existing = getChatKey(chatId);
  if (existing) return existing;
  const key = await generateChatKey();
  setChatKey(chatId, key);
  return key;
}

const ENCRYPTION_PREFS_PREFIX = "flopram_encryption_";

export function isEncryptionEnabled(chatId: string): boolean {
  if (typeof window === "undefined") return false;
  const val = localStorage.getItem(ENCRYPTION_PREFS_PREFIX + chatId);
  return val === "true";
}

export function setEncryptionEnabled(chatId: string, enabled: boolean): void {
  localStorage.setItem(ENCRYPTION_PREFS_PREFIX + chatId, String(enabled));
}

// DarkWeb & Ephemeral - memory-only keys, no localStorage, auto-wipe
const ephemeralKeys = new Map<string, Uint8Array>();
const onionKeys = new Map<string, Uint8Array>();

export function setEphemeralKey(id: string, key: Uint8Array | string): void {
  ephemeralKeys.set(id, toUint8Array(key));
}
export function getEphemeralKey(id: string): Uint8Array | null {
  return ephemeralKeys.get(id) || null;
}
export function wipeEphemeralKey(id: string): void {
  const key = ephemeralKeys.get(id);
  if (key) {
    // Overwrite memory before dropping the key.
    const scrub = crypto.getRandomValues(new Uint8Array(32));
    for (let i = 0; i < Math.min(key.length, scrub.length); i++) key[i] = scrub[i];
    ephemeralKeys.delete(id);
  }
  onionKeys.delete(id);
}
export function wipeAllEphemeral(): void {
  ephemeralKeys.clear();
  onionKeys.clear();
}

export function generateEphemeralKey(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(32));
}

export async function deriveDarkKey(code: string, salt?: Uint8Array | string | null): Promise<Uint8Array> {
  const seed = new TextEncoder().encode(`${code || ""}:${bytesToBase64(toUint8Array(salt ?? new Uint8Array()))}`);
  const hash = await crypto.subtle.digest("SHA-256", toArrayBuffer(seed));
  return new Uint8Array(hash);
}

export type EphemeralPayload = { ciphertext: Uint8Array; iv: Uint8Array; tag: Uint8Array };

export async function encryptEphemeral(plaintext: string, ephemeralKey: Uint8Array | string): Promise<EphemeralPayload> {
  const key = await importKey(ephemeralKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: ALGORITHM, iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(encoded)
  ));
  const ciphertext = sealed.slice(0, sealed.length - 16);
  const tag = sealed.slice(sealed.length - 16);
  return { ciphertext, iv, tag };
}

export function serializeEphemeral(payload: EphemeralPayload): string {
  const combined = new Uint8Array(payload.iv.length + payload.ciphertext.length + payload.tag.length);
  combined.set(payload.iv, 0);
  combined.set(payload.ciphertext, payload.iv.length);
  combined.set(payload.tag, payload.iv.length + payload.ciphertext.length);
  return bytesToBase64(combined);
}

export async function decryptEphemeral(payload: string | String | { ciphertext: Uint8Array | string; iv: Uint8Array | string; tag: Uint8Array | string }, ephemeralKey: Uint8Array | string): Promise<string> {
  const key = await importKey(ephemeralKey);

  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  let tag: Uint8Array;

  if (payload && typeof payload === "object" && ("ciphertext" in payload || "iv" in payload || "tag" in payload)) {
    iv = toUint8Array((payload as any).iv ?? new Uint8Array(12));
    ciphertext = toUint8Array((payload as any).ciphertext ?? new Uint8Array());
    tag = toUint8Array((payload as any).tag ?? new Uint8Array());
  } else {
    const raw = toUint8Array(typeof payload === "string" ? payload : String(payload ?? ""));
    if (raw.length < 28) throw new Error("Invalid ephemeral payload");
    iv = raw.slice(0, 12);
    ciphertext = raw.slice(12, raw.length - 16);
    tag = raw.slice(raw.length - 16);
  }

  const sealed = new Uint8Array(ciphertext.length + tag.length);
  sealed.set(ciphertext, 0);
  sealed.set(tag, ciphertext.length);

  try {
    const decrypted = await crypto.subtle.decrypt({ name: ALGORITHM, iv: toArrayBuffer(iv) }, key, toArrayBuffer(sealed));
    return new TextDecoder().decode(decrypted);
  } catch {
    throw new Error("Unable to decrypt ephemeral payload");
  }
}

// Onion routing simulation: 3-layer encrypt for darkweb (entry -> middle -> exit)
export async function onionEncrypt(plaintext: string, roomKey: string): Promise<{ ciphertext: string; hops: string[] }> {
  const hopKeys = [await generateChatKey(), await generateChatKey(), await generateChatKey()];
  let ct = plaintext;
  for (const hk of hopKeys) {
    ct = await encryptMessage(ct, hk);
  }
  ct = await encryptMessage(ct, roomKey);
  const hops = hopKeys.map((_, i) => `Relay_${i}_${Math.random().toString(36).slice(2, 6)}`);
  return { ciphertext: ct, hops };
}
export async function onionDecrypt(ciphertext: string, roomKey: string): Promise<string> {
  try {
    return await decryptMessage(ciphertext, roomKey);
  } catch {
    return "[dark message]";
  }
}
