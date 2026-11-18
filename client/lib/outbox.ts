"use client";

import { messagesApi } from "@/lib/api";
import type { Message } from "@/lib/types";

/**
 * Persistent outgoing queue ("outbox") for text messages.
 *
 * WhatsApp behavior: a message composed while offline stays queued, shows
 * as pending, survives an app restart, and is delivered automatically the
 * moment connectivity returns. Until now a failed send only lived in
 * component state (and was lost on reload).
 *
 * Text-only by design: binary FormData cannot be serialized into
 * localStorage. Attachments still require a connection, matching the
 * existing upload constraints.
 */

const VERSION = 1;
const PREFIX = `flopram:outbox:v${VERSION}`;
/** Guardrail: never let a corrupt queue grow without bound. */
const MAX_ITEMS = 100;

export interface OutboxItem {
  /** Local id — also used for the optimistic bubble. */
  id: string;
  chatId: string;
  text: string;
  replyToId?: string;
  quotedStatusId?: string;
  createdAt: number;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function keyFor(userId: string): string {
  return `${PREFIX}:${userId}`;
}

export function readOutbox(userId: string | null | undefined): OutboxItem[] {
  if (!userId) return [];
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(keyFor(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i: any) =>
        i && typeof i.id === "string" && typeof i.chatId === "string" && typeof i.text === "string"
    );
  } catch {
    return [];
  }
}

function writeOutbox(userId: string, items: OutboxItem[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(keyFor(userId), JSON.stringify(items.slice(-MAX_ITEMS)));
  } catch {
    // Quota/disabled storage: fall back to the in-session retry UI.
  }
}

export function enqueueOutbox(
  userId: string | null | undefined,
  item: Omit<OutboxItem, "createdAt"> & { createdAt?: number }
): void {
  if (!userId || !item.text.trim()) return;
  const items = readOutbox(userId);
  // Same local id twice (mount + retry) must not duplicate the queue row.
  if (items.some((i) => i.id === item.id)) return;
  items.push({ ...item, createdAt: item.createdAt ?? Date.now() });
  writeOutbox(userId, items);
}

export function dequeueOutbox(userId: string | null | undefined, id: string): void {
  if (!userId) return;
  const items = readOutbox(userId).filter((i) => i.id !== id);
  writeOutbox(userId, items);
}

export function outboxCount(userId: string | null | undefined): number {
  return readOutbox(userId).length;
}

/**
 * Attempts to deliver every queued message, oldest first. Stops at the
 * first failure (still offline / server unreachable) and keeps the rest
 * queued — they will be retried on the next online event or app launch.
 *
 * Returns the successfully delivered server messages so the caller can
 * merge them into the open conversation.
 */
let flushing = false;
export async function flushOutbox(
  userId: string | null | undefined,
  filter?: (item: OutboxItem) => boolean
): Promise<Message[]> {
  if (!userId || flushing) return [];
  flushing = true;
  try {
    const queued = readOutbox(userId).filter((i) => (filter ? filter(i) : true));
    const delivered: Message[] = [];
    for (const item of queued) {
      try {
        const payload: {
          text: string;
          replyToId?: string;
          quotedStatusId?: string;
        } = { text: item.text };
        if (item.replyToId) payload.replyToId = item.replyToId;
        if (item.quotedStatusId) payload.quotedStatusId = item.quotedStatusId;
        const message = await messagesApi.send(item.chatId, payload);
        dequeueOutbox(userId, item.id);
        if (message) delivered.push(message as Message);
      } catch {
        // Still offline (or the send failed hard): leave this and newer
        // items queued instead of hammering the server.
        break;
      }
    }
    return delivered;
  } finally {
    flushing = false;
  }
}
