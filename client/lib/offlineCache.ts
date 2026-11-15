"use client";

import type { Chat, Message } from "@/lib/types";

/**
 * Offline read cache (Tier 1).
 *
 * Best-effort, per-user, versioned localStorage snapshots of the last
 * successfully fetched chats and per-chat messages. The app hydrates from
 * here on launch so it opens with last-known content when the network is
 * unavailable (Android WebView included), then refreshes over the network
 * when possible (stale-while-revalidate).
 *
 * Deliberately not a source of truth: every write is wrapped so quota
 * errors / disabled storage degrade to "online-only" behavior.
 */

const VERSION = 1;
const PREFIX = `flopram:offline:v${VERSION}`;
/** Per-key hard cap; oversized payloads are skipped rather than risking quota. */
const MAX_KEY_BYTES = 4 * 1024 * 1024;
/** Keep the tail of each conversation; older history reloads when online. */
export const MESSAGE_CACHE_LIMIT = 300;

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function cacheKey(userId: string, kind: string): string {
  return `${PREFIX}:${userId}:${kind}`;
}

/** Reads and parses one cache entry; null on missing/corrupt/foreign data. */
export function readCache<T>(userId: string | null | undefined, kind: string): T | null {
  if (!userId) return null;
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(cacheKey(userId, kind));
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Writes one cache entry. Silently skips oversized payloads and quota errors. */
export function writeCache<T>(userId: string | null | undefined, kind: string, value: T): void {
  if (!userId) return;
  const store = storage();
  if (!store) return;
  try {
    const raw = JSON.stringify(value);
    if (raw.length > MAX_KEY_BYTES) return;
    store.setItem(cacheKey(userId, kind), raw);
  } catch {
    // Quota exceeded or storage disabled: offline reads stay unavailable,
    // online behavior is unaffected.
  }
}

export function cacheChats(userId: string | null | undefined, chats: Chat[]): void {
  writeCache(userId, "chats", chats);
}

export function readCachedChats(userId: string | null | undefined): Chat[] | null {
  const cached = readCache<Chat[]>(userId, "chats");
  return Array.isArray(cached) ? cached : null;
}

export function cacheMessages(userId: string | null | undefined, chatId: string, messages: Message[]): void {
  if (!chatId) return;
  const tail = messages.length > MESSAGE_CACHE_LIMIT
    ? messages.slice(messages.length - MESSAGE_CACHE_LIMIT)
    : messages;
  writeCache(userId, `messages:${chatId}`, tail);
}

export function readCachedMessages(userId: string | null | undefined, chatId: string): Message[] | null {
  if (!chatId) return null;
  const cached = readCache<Message[]>(userId, `messages:${chatId}`);
  return Array.isArray(cached) ? cached : null;
}

/** Removes every cache entry for one user (e.g. on explicit sign-out). */
export function clearCachedUser(userId: string | null | undefined): void {
  if (!userId) return;
  const store = storage();
  if (!store) return;
  try {
    const userPrefix = `${PREFIX}:${userId}:`;
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key && key.startsWith(userPrefix)) doomed.push(key);
    }
    doomed.forEach((key) => store.removeItem(key));
  } catch {
    // Best-effort cleanup only.
  }
}
