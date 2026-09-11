import { Response, NextFunction } from "express";
import { AuthRequest } from "../types/express";

interface Attempt {
  count: number;
  resetAt: number;
}

// In-memory PIN/secret attempt tracker. Resets on restart/redeploy —
// acceptable for this scale; move to Redis if running multiple instances.
const attempts = new Map<string, Attempt>();

const DEFAULT_MAX = 10;
const DEFAULT_WINDOW_MS = 10 * 60 * 1000;

function record(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const cur = attempts.get(key);
  if (!cur || cur.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  cur.count += 1;
  if (cur.count > max) return true;
  return false;
}

export function clearAttempts(key: string) {
  attempts.delete(key);
}

// Periodic cleanup so the map can't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of attempts) {
    if (v.resetAt <= now) attempts.delete(k);
  }
}, 5 * 60 * 1000).unref?.();

/**
 * Throttle short-secret verification (2FA PINs, app-lock PINs, pairing
 * codes, admin secret). Short secrets are brute-forceable without this:
 * a 6-digit PIN falls in hours at unrestricted rates.
 */
export function throttlePin(getKey: (req: AuthRequest) => string, max = DEFAULT_MAX, windowMs = DEFAULT_WINDOW_MS) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const key = getKey(req);
      if (record(key, max, windowMs)) {
        res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
        return res.status(429).json({ error: "Too many attempts. Try again later." });
      }
      next();
    } catch {
      next();
    }
  };
}

export function clearPinAttempts(key: string) {
  clearAttempts(key);
}
