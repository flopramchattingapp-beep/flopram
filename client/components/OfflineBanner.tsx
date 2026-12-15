"use client";

/**
 * Connectivity is handled quietly by the message outbox and retry logic.
 * Deliberately render no global offline banner: transient host/DNS failures
 * must not cover the app or suggest that the user should leave the screen.
 */
export default function OfflineBanner() {
  return null;
}
