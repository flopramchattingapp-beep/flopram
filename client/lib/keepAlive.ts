/**
 * Android foreground keepalive bridge.
 *
 * The native shell (MainActivity) exposes `window.FlopramKeepAlive`, backed
 * by a small foreground service. Keeping the process alive keeps the
 * Socket.IO connection and WebRTC audio running while the app is
 * backgrounded, so existing socket events still raise local notifications.
 *
 * No Firebase/FCM involved. Known limit: if Android force-stops the app (or
 * an aggressive OEM kills it), nothing can be delivered until relaunch.
 *
 * All helpers are no-ops on web/Tauri.
 */

interface KeepAliveBridge {
  start?: () => void;
  startCallMode?: () => void;
  stop?: () => void;
  setConnectionState?: (state: string) => void;
  setImmersive?: (enabled: boolean) => void;
  notifyMessageNative?: (chatId: string, title: string, body: string) => void;
}

function bridge(): KeepAliveBridge | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as any).FlopramKeepAlive as KeepAliveBridge | undefined;
  return candidate && typeof candidate === "object" ? candidate : null;
}

export function startKeepAliveService(): void {
  try {
    bridge()?.start?.();
  } catch {}
}

/**
 * Upgrade the foreground service to microphone/camera types while a call is
 * live. Android requires this to keep capture working after backgrounding.
 * Must be called while the activity is visible (it is: call start/accept).
 */
export function enterCallKeepAlive(): void {
  try {
    bridge()?.startCallMode?.();
  } catch {}
}

/** Downgrade back to the plain data-sync service after a call ends. */
export function exitCallKeepAlive(): void {
  try {
    bridge()?.start?.();
  } catch {}
}

export type ConnectionState = "connected" | "connecting" | "offline";

/**
 * Push the REAL socket state to the foreground service so its notification
 * never claims a connection that isn't there. No-op on web/Tauri.
 */
export function setConnectionState(state: ConnectionState): void {
  try {
    bridge()?.setConnectionState?.(state);
  } catch {}
}

/**
 * Hide the Android system nav/status bars (sticky immersive) so statuses,
 * calls and media truly cover the whole screen. Swipe reveals the bars
 * transiently; exitImmersive() restores normal chrome. No-op elsewhere.
 */
export function enterImmersive(): void {
  try {
    bridge()?.setImmersive?.(true);
  } catch {}
}

export function exitImmersive(): void {
  try {
    bridge()?.setImmersive?.(false);
  } catch {}
}

/**
 * True when the native shell can post shade notifications with an inline
 * reply box (MainActivity bridge present). When false, callers fall back
 * to the LocalNotifications plugin (no reply action).
 */
export function hasQuickReplyBridge(): boolean {
  return typeof bridge()?.notifyMessageNative === "function";
}

/**
 * Post a message notification through the NATIVE path, which attaches a
 * direct-reply action so the user can respond from the shade. Returns
 * false when the native path is unavailable (caller falls back to plugin).
 */
export function notifyNativeMessage(chatId: string, title: string, body: string): boolean {
  try {
    const native = bridge()?.notifyMessageNative;
    if (typeof native !== "function") return false;
    native(chatId, title, body);
    return true;
  } catch {
    return false;
  }
}

export function stopKeepAliveService(): void {
  try {
    bridge()?.stop?.();
  } catch {}
}

export function hasKeepAliveBridge(): boolean {
  return !!bridge();
}
