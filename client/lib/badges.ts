"use client";

import { useEffect, useState } from "react";

/**
 * Dock badge store — honest counts only, every badge backed by real data:
 *
 *  - calls    → missed calls (calls history: entries not marked seen)
 *  - channels → channels whose message count grew since last seen
 *               (the server returns `_count.messages` on every list call)
 *  - orders   → unseen transaction events (ORDER_CREATED, PAYMENT_*, …)
 *               seeded from /notifications and pushed live via `tx-event`
 *  - updates  → a mobile app update is available (dot on the You tab)
 *
 * Chats (totalUnread) and Updates (unviewed statuses) already had real
 * sources; AI/Communities intentionally have NO badge: there is no server
 * data source for "new" there, and fabricated counts are not acceptable.
 *
 * Subscribers re-render via useBadge(name); all state is per-user in
 * localStorage so the badge survives cold starts.
 */

const PREFIX = "flopram_badges";

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const listeners = new Set<() => void>();
function notifyAll() {
  listeners.forEach((l) => {
    try { l(); } catch {}
  });
}

/* ------------------------------- calls ------------------------------- */

function callsKey(userId: string) { return `${PREFIX}_calls_seen_${userId}`; }

/** IDs of calls already surfaced to the user. */
function readSeenCalls(userId: string): string[] {
  return readJSON<string[]>(callsKey(userId), []);
}

export function addMissedCall(userId: string, callId: string) {
  if (!userId || !callId) return;
  const seen = readSeenCalls(userId);
  if (seen.includes(callId)) return;
  seen.push(callId);
  writeJSON(callsKey(userId), seen);
  notifyAll();
}

/** Mark all currently-listed calls as seen (opening the Calls tab). */
export function markCallsSeen(userId: string, callIds: string[]) {
  if (!userId) return;
  writeJSON(callsKey(userId), callIds);
  notifyAll();
}

export function countMissedCalls(userId: string, calls: any[]): number {
  const seen = new Set(readSeenCalls(userId));
  return (calls || []).filter((c) => c?.id && !seen.has(c.id)).length;
}

/* ------------------------------ channels ------------------------------ */

function channelsKey(userId: string) { return `${PREFIX}_channels_counts_${userId}`; }

/** Map channelId → message count when last seen. */
function readChannelCounts(userId: string): Record<string, number> {
  return readJSON<Record<string, number>>(channelsKey(userId), {});
}

function writeChannelCounts(userId: string, counts: Record<string, number>) {
  writeJSON(channelsKey(userId), counts);
  notifyAll();
}

/** How many channels have new posts since the user last saw them. */
export function countNewChannels(userId: string, channels: any[]): number {
  const seen = readChannelCounts(userId);
  return (channels || []).filter(
    (c) => c?.id && typeof c?._count?.messages === "number" && c._count.messages > (seen[c.id] ?? c._count.messages)
  ).length;
}

/** First visit to a channel marks it read (counts sync to current). */
export function markChannelSeen(userId: string, channelId: string, messageCount: number) {
  if (!userId || !channelId) return;
  const counts = readChannelCounts(userId);
  counts[channelId] = messageCount;
  writeChannelCounts(userId, counts);
}

/** Opening the Channels tab marks every listed channel read. */
export function markChannelsSeenFor(userId: string, channels: any[]) {
  if (!userId) return;
  const counts = readChannelCounts(userId);
  (channels || []).forEach((c) => {
    if (c?.id && typeof c?._count?.messages === "number") counts[c.id] = c._count.messages;
  });
  writeChannelCounts(userId, counts);
}

/* ------------------------------ orders ------------------------------- */

/**
 * Orders/portfolio badge = the server's unread transaction-event count
 * (GET /notifications/unread-count is authoritative; `tx-event` sockets
 * bump it live; opening Orders marks events read server-side).
 */
function ordersCountKey(userId: string) { return `${PREFIX}_orders_unread_${userId}`; }

function readOrdersCount(userId: string): number {
  return readJSON<number>(ordersCountKey(userId), 0) || 0;
}

function writeOrdersCount(userId: string, n: number) {
  writeJSON(ordersCountKey(userId), Math.max(0, n | 0));
  notifyAll();
}

/** Seed/sync from the server (mount, reconnect, refresh). */
export function setOrdersUnreadCount(userId: string, n: number) {
  if (!userId) return;
  writeOrdersCount(userId, n);
}

/** A live `tx-event` just arrived (ORDER_CREATED, PAYMENT_*, …). */
export function bumpOrdersUnread(userId: string) {
  if (!userId) return;
  writeOrdersCount(userId, readOrdersCount(userId) + 1);
}

/** Opening Orders/Portfolio: the caller marks events read server-side. */
export function markOrdersSeen(userId: string) {
  if (!userId) return;
  writeOrdersCount(userId, 0);
}

export function countUnseenTxEvents(userId: string): number {
  return readOrdersCount(userId);
}

/* ------------------------------ updates ------------------------------ */

function updatesKey(userId: string) { return `${PREFIX}_update_seen_version_${userId}`; }

let updateVersion: string | null = null;

/** MobileAppUpdater calls this when an update is available. */
export function setUpdateAvailable(userId: string, version: string | null) {
  updateVersion = version;
  notifyAll();
}

export function markUpdateSeen(userId: string, version: string) {
  if (!userId) return;
  try { localStorage.setItem(updatesKey(userId), version); } catch {}
  notifyAll();
}

export function isUpdateUnseen(userId: string): boolean {
  if (!updateVersion) return false;
  let lastSeen: string | null = null;
  try { lastSeen = localStorage.getItem(updatesKey(userId)); } catch {}
  return lastSeen !== updateVersion;
}

/* ------------------------------- hooks ------------------------------- */

function useBadgeSync() {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = () => force((n) => n + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
}

/** Live missed-calls count for the dock. */
export function useCallsBadge(userId: string, calls: any[]): number {
  useBadgeSync();
  return countMissedCalls(userId, calls);
}

/** Live "channels with new posts" count for the dock. */
export function useChannelsBadge(userId: string, channels: any[]): number {
  useBadgeSync();
  return countNewChannels(userId, channels);
}

/** Live unseen transaction events (orders/portfolio). */
export function useOrdersBadge(userId: string): number {
  useBadgeSync();
  return countUnseenTxEvents(userId);
}

/** Update-available dot for the You tab. */
export function useUpdatesDot(userId: string): boolean {
  useBadgeSync();
  return isUpdateUnseen(userId);
}
