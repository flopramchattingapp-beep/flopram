"use client";

import { useEffect, useCallback, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { startKeepAliveService } from "@/lib/keepAlive";

export const NATIVE_OPEN_CHAT_EVENT = "flopram:open-chat";

/** Notification channels (Android 8+): messages and calls tune separately. */
const MESSAGES_CHANNEL = "flopram-messages";
const CALLS_CHANNEL = "flopram-calls";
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
        // Calls: separate channel so calls stay audible even if message
        // notifications are individually tuned down by the user.
        await LocalNotifications.createChannel({
          id: CALLS_CHANNEL,
          name: "Calls",
          description: "Incoming call alerts",
          importance: 5,
          visibility: 1,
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
        if (!readyRef.current || !Capacitor.isNativePlatform()) return;
        if (typeof document !== "undefined" && document.visibilityState === "visible") return;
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
      if (!readyRef.current || !Capacitor.isNativePlatform()) return;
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
      if (!readyRef.current || !Capacitor.isNativePlatform()) return;
      const id = lastCallNotificationId;
      if (id == null) return;
      lastCallNotificationId = null;
      const { LocalNotifications } = await import("@capacitor/local-notifications");
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch {}
  }, []);

  return { notifyMessage, notifyCall, clearCallNotification };
}
