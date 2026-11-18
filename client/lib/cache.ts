"use client";

// Lightweight in-memory cache - load once, reuse instantly (SWR-lite)
// No external deps. Supports TTL, deduping, and optimistic patches.

type CacheEntry<T> = { data: T; ts: number; promise?: Promise<T> };
const store = new Map<string, CacheEntry<any>>();
const DEFAULT_TTL = 30_000; // 30s for chats/users, messages shorter
const TTL_BY_PREFIX: Record<string, number> = {
  "/chats": 15_000,
  "/chats/users": 60_000,
  "/messages": 10_000,
  "/channels": 20_000,
  "/communities": 20_000,
  "/statuses": 15_000,
  "/calls": 15_000,
};

function ttlFor(key: string) {
  for (const [prefix, ttl] of Object.entries(TTL_BY_PREFIX)) {
    if (key.includes(prefix)) return ttl;
  }
  return DEFAULT_TTL;
}

export function getCache<T>(key: string): T | undefined {
  const e = store.get(key);
  if (!e) return undefined;
  if (Date.now() - e.ts > ttlFor(key)) {
    // stale-while-revalidate: return stale but mark for revalidate
    return e.data;
  }
  return e.data;
}

export function isStale(key: string): boolean {
  const e = store.get(key);
  if (!e) return true;
  return Date.now() - e.ts > ttlFor(key);
}

export function setCache<T>(key: string, data: T) {
  store.set(key, { data, ts: Date.now() });
}

export function patchCache<T>(key: string, updater: (prev: T | undefined) => T) {
  const prev = getCache<T>(key);
  const next = updater(prev);
  setCache(key, next);
  return next;
}

export function invalidate(prefix?: string) {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const k of [...store.keys()]) {
    if (k.includes(prefix)) store.delete(k);
  }
}

export function invalidateExact(key: string) {
  store.delete(key);
}

// Deduped fetch - if a request for same key is in-flight, reuse its promise
export async function dedupedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = store.get(key);
  if (existing?.promise) return existing.promise as Promise<T>;

  const cached = getCache<T>(key);
  const stale = isStale(key);

  // If we have fresh cache, return instantly and revalidate in background
  if (cached !== undefined && !stale) {
    return cached;
  }

  const promise = fetcher()
    .then((data) => {
      setCache(key, data);
      store.set(key, { data, ts: Date.now() });
      return data;
    })
    .catch((e) => {
      // on error, clear promise but keep stale data if any
      const cur = store.get(key);
      if (cur) delete cur.promise;
      throw e;
    });

  if (cached !== undefined && stale) {
    // stale-while-revalidate: return stale now, update cache in background
    store.set(key, { data: cached, ts: existing?.ts || 0, promise });
    // fire and forget revalidation
    promise.catch(() => {});
    return cached;
  }

  store.set(key, { data: cached as T, ts: Date.now(), promise });
  const result = await promise;
  return result;
}

/**
 * Cache-then-network: paint the (possibly stale) cache immediately via
 * `onStale`, but ALWAYS resolve with fresh network data. This fixes the
 * WhatsApp-critical case where a chat reopened within the TTL showed
 * history missing messages that had just arrived — the SWR path above
 * returned stale rows and its revalidated result never reached React.
 * On network failure the stale paint is the fallback (offline-proof).
 */
export async function cacheThenNetwork<T>(
  key: string,
  fetcher: () => Promise<T>,
  onStale?: (stale: T) => void
): Promise<T> {
  const cached = getCache<T>(key);
  if (cached !== undefined && isStale(key)) onStale?.(cached);

  // Drop the (stale) entry BEFORE fetching: the underlying fetcher runs
  // through dedupedFetch with this same key, and its stale-while-revalidate
  // path would otherwise hand us stale data back as "fresh". With the
  // entry cleared, the inner call performs a real network fetch and
  // re-populates the cache for the next paint.
  invalidateExact(key);

  const promise = fetcher()
    .then((data) => {
      store.set(key, { data, ts: Date.now() });
      return data;
    })
    .catch((e) => {
      const cur = store.get(key);
      if (cur) delete cur.promise;
      // Offline / server down: fall back to the cache so the UI keeps
      // showing the last known messages (WhatsApp-style).
      if (cached !== undefined) return cached;
      throw e;
    });

  return promise;
}

// For optimistic updates: snapshot + rollback
export function snapshot<T>(key: string): T | undefined {
  return getCache<T>(key);
}
export function restore<T>(key: string, snap: T | undefined) {
  if (snap === undefined) store.delete(key);
  else setCache(key, snap);
}
