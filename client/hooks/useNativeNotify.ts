"use client";

import { useEffect, useCallback, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { startKeepAliveService, notifyNativeMessage } from "@/lib/keepAlive";

export const NATIVE_OPEN_CHAT_EVENT = "flopram:open-chat";

/** Notification channels (Android 8+): messages and calls tune separately. */
const MESSAGES_CHANNEL = "flopram-messages";
// v2: Android channels are IMMUTABLE once created. The original
// "flopram-calls" channel was created by older builds without a sound, so
// declaring sound:"flopram_ring" on it again was a silent no-op on every
// upgraded install ("calls are silent"). A brand-new channel id is the only
// way to ship ringtone settings to devices that already have the old one.
const CALLS_CHANNEL = "flopram-calls-v2";
/** Id of the currently-ringing incoming-call notification (module scope so
 *  clearCallNotification can dismiss it from anywhere in the app). */
let lastCallNotificationId: number | null = null;

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  let permission = await LocalNotifications.checkPermissions();
  if (permission.display === "prompt") {
    permission = await LocalNotifications.requestPermissions();
  }
  return permission.display === "granted";
}

/**
 * Lazily guarantees notification permission right before posting: some
 * users deny the first prompt (or the prompt never fired while the app
 * was backgrounded), which previously made every notification silently
 * no-op for the whole session. Now each send re-checks and re-prompts
 * once, and returns whether it may proceed.
 */
async function ensurePermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== "granted") {
    perm = await LocalNotifications.requestPermissions();
  }
  return perm.display === "granted";
}

/** Current notification permission state (for the Settings banner). */
export async function getNativeNotificationPermissionState(): Promise<
  "granted" | "denied" | "unsupported"
> {
  if (!Capacitor.isNativePlatform()) return "unsupported";
  try {
    const { LocalNotifications } = await import("@capacitor/local-notifications");
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display === "granted") return "granted";
    if (perm.display === "denied") return "denied";
    return "denied"; // "prompt" also surfaces as actionable-denied in the banner
  } catch {
    return "denied";
  }
}

/**
 * Real-time alerts on native shells (Capacitor) via local notifications.
 * Fires for incoming messages/calls while the app is hidden or in the
 * background with the WebView alive. Web keeps Web Push; Tauri keeps its
 * updater + web notification path. True killed-app push needs FCM
 * (Firebase project) and is intentionally out of scope here.
 */
export function useNativeNotify() {
  const readyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!Capacitor.isNativePlatform()) return;
        // Keep the process (socket + WebRTC) alive in the background. This is
        // the Firebase-free real-time notification path.
        startKeepAliveService();
        const { LocalNotifications } = await import("@capacitor/local-notifications");
        let perm = await LocalNotifications.checkPermissions();
        // Android 13+: existing accounts may never have been asked (onboarding
        // only prompts new users). Ask once at chat mount so local
        // notifications and the keepalive notice are actually visible.
        if (perm.display === "prompt") {
          perm = await LocalNotifications.requestPermissions();
        }
        // Messages: heads-up + sound + vibration.
        await LocalNotifications.createChannel({
          id: MESSAGES_CHANNEL,
          name: "Messages",
          description: "New message alerts",
          importance: 5,
          visibility: 1,
          vibration: true,
        }).catch(() => {});
        // Calls: separate channel with its own ringtone (res/raw/flopram_ring,
        // synthesized by scripts/android-keepalive.js) so calls stay audible
        // even if message notifications are individually tuned down.
        await LocalNotifications.createChannel({
          id: CALLS_CHANNEL,
          name: "Calls",
          description: "Incoming call alerts",
          importance: 5,
          visibility: 1,
          sound: "flopram_ring",
          vibration: true,
        }).catch(() => {});
        if (!cancelled) readyRef.current = perm.display === "granted";
        await LocalNotifications.addListener(
          "localNotificationActionPerformed",
          (action: any) => {
            const chatId = action?.notification?.extra?.chatId;
            if (chatId) {
              window.dispatchEvent(
                new CustomEvent(NATIVE_OPEN_CHAT_EVENT, { detail: { chatId } })
              );
            }
          }
        ).catch(() => {});
      } catch (error) {
        console.error("Native notification setup failed:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const notifyMessage = useCallback(
    async (title: string, body: string, chatId?: string) => {
      try {
        if (!Capacitor.isNativePlatform()) return;
        if (typeof document !== "undefined" && document.visibilityState === "visible") return;
        // Prefer the native path: it attaches an inline reply action so the
        // user can answer straight from the notification shade.
        if (chatId && notifyNativeMessage(chatId, title, body)) return;
        // Fallback (and non-quick-reply shells): plugin notification, but
        // re-verify permission first — a denied prompt used to disable
        // notifications silently for the entire session.
        if (!(await ensurePermission())) return;
        const { LocalNotifications } = await import("@capacitor/local-notifications");
        await LocalNotifications.schedule({
          notifications: [
            {
              id: Date.now() % 2147483647,
              title,
              body,
              channelId: MESSAGES_CHANNEL,
              smallIcon: "ic_stat_icon",
              // Android stacks per-chat alerts into one expandable group.
              group: "flopram-chats",
              groupSummary: false,
              extra: chatId ? { chatId } : undefined,
              autoCancel: true,
            },
          ],
        });
      } catch {}
    },
    []
  );

  const notifyCall = useCallback(async (title: string, body: string, chatId?: string) => {
    try {
      if (!Capacitor.isNativePlatform()) return;
      if (!(await ensurePermission())) return;
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      // A ringing call should not be swipe-dismissable: it stays until the
      // call is answered/declined (clearCallNotification) or times out.
      const id = Date.now() % 2147483647;
      lastCallNotificationId = id;
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: CALLS_CHANNEL,
            smallIcon: "ic_stat_icon",
            extra: chatId ? { chatId, call: true } : undefined,
            autoCancel: false,
            ongoing: true,
          },
        ],
      });
    } catch {}
  }, []);

  /** Dismiss the ringing-call notification once the call resolves. */
  const clearCallNotification = useCallback(async () => {
    try {
      if (!Capacitor.isNativePlatform()) return;
      const id = lastCallNotificationId;
      if (id == null) return;
      lastCallNotificationId = null;
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch {}
  }, []);

  return { notifyMessage, notifyCall, clearCallNotification };
}
