"use client";

import { useEffect, useCallback, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { startKeepAliveService } from "@/lib/keepAlive";

export const NATIVE_OPEN_CHAT_EVENT = "flopram:open-chat";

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
        await LocalNotifications.createChannel({
          id: "flopram-messages",
          name: "Messages",
          description: "New message and call alerts",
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
              channelId: "flopram-messages",
              smallIcon: "ic_stat_icon",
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
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Date.now() % 2147483647,
            title,
            body,
            channelId: "flopram-messages",
            smallIcon: "ic_stat_icon",
            sound: undefined,
            extra: chatId ? { chatId } : undefined,
            autoCancel: true,
            ongoing: false,
          },
        ],
      });
    } catch {}
  }, []);

  return { notifyMessage, notifyCall };
}
