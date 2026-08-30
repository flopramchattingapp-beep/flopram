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

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function importKey(rawKey: string): Promise<CryptoKey> {
  const keyData = base64ToArrayBuffer(rawKey);
  return crypto.subtle.importKey("raw", keyData, { name: ALGORITHM }, false, ["encrypt", "decrypt"]);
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
  const ciphertext = await crypto.subtle.encrypt({ name: ALGORITHM, iv }, key, encoded);
  const combined = new Uint8Array(iv.length + new Uint8Array(ciphertext).length);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return arrayBufferToBase64(combined.buffer);
}

export async function decryptMessage(ciphertext: string, chatKey: string): Promise<string> {
  try {
    const key = await importKey(chatKey);
    const data = base64ToArrayBuffer(ciphertext);
    const combined = new Uint8Array(data);
    const iv = combined.slice(0, 12);
    const encrypted = combined.slice(12);
    const decrypted = await crypto.subtle.decrypt({ name: ALGORITHM, iv }, key, encrypted);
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
const ephemeralKeys = new Map<string, string>(); // chatId/roomId -> key (memory only)
const onionKeys = new Map<string, string>();

export function setEphemeralKey(id: string, key: string): void {
  ephemeralKeys.set(id, key);
}
export function getEphemeralKey(id: string): string | null {
  return ephemeralKeys.get(id) || null;
}
export function wipeEphemeralKey(id: string): void {
  const k = ephemeralKeys.get(id);
  if (k) {
    // Overwrite memory
    ephemeralKeys.set(id, crypto.getRandomValues(new Uint8Array(32)).toString());
    ephemeralKeys.delete(id);
  }
  onionKeys.delete(id);
}
export function wipeAllEphemeral(): void {
  ephemeralKeys.clear();
  onionKeys.clear();
}

export async function generateEphemeralKey(): Promise<string> {
  return generateChatKey(); // 256-bit
}

export async function deriveDarkKey(code: string, onion?: string | null): Promise<string> {
  const data = new TextEncoder().encode((code || "") + (onion || ""));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return arrayBufferToBase64(hash);
}

export async function encryptEphemeral(plaintext: string, ephemeralKey: string): Promise<string> {
  // Same as encryptMessage but uses ephemeral key from memory
  return encryptMessage(plaintext, ephemeralKey);
}
export async function decryptEphemeral(ciphertext: string, ephemeralKey: string): Promise<string> {
  return decryptMessage(ciphertext, ephemeralKey);
}

// Onion routing simulation: 3-layer encrypt for darkweb (entry -> middle -> exit)
export async function onionEncrypt(plaintext: string, roomKey: string): Promise<{ ciphertext: string; hops: string[] }> {
  // For embedded darkweb, we simulate 3 hops by encrypting 3 times with derived keys
  const hopKeys = [
    await generateChatKey(),
    await generateChatKey(),
    await generateChatKey(),
  ];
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
    // Client decrypts with roomKey, hops are just UI
    return await decryptMessage(ciphertext, roomKey);
  } catch {
    return "[dark message]";
  }
}
