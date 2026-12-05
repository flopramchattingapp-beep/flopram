"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export function useNotifications(userId?: string) {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [supported, setSupported] = useState(false);
  const swRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setSupported(true);
    setPermission(Notification.permission);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").then((reg) => {
        swRef.current = reg;
      }).catch(() => {});
    }
  }, []);

  const getAuthHeaders = useCallback(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    } as Record<string, string>;
  }, []);

  const registerSubscription = useCallback(async (sub: PushSubscription) => {
    // The server stores base64url strings. The old implementation posted
    // numeric byte arrays, which Prisma rejected and web-push could not sign
    // with. Always re-register an existing subscription too: a browser can
    // hold one while the server row has been cleaned up (for example after an
    // expired endpoint was pruned).
    const p256dh = sub.getKey("p256dh");
    const auth = sub.getKey("auth");
    if (!p256dh || !auth) throw new Error("Push subscription is missing encryption keys");
    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({
        endpoint: sub.endpoint,
        p256dh: bufferToBase64Url(p256dh),
        auth: bufferToBase64Url(auth),
      }),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail?.error || `Push registration failed (${response.status})`);
    }
  }, [getAuthHeaders]);

  const subscribeToPush = useCallback(async () => {
    if (!swRef.current || permission !== "granted") return null;
    try {
      const vapidRes = await fetch("/api/push/vapid-public-key", { headers: getAuthHeaders() }).then((r) => r.json());
      if (!vapidRes.publicKey) {
        console.warn("Push is not configured on the server.");
        return null;
      }

      const applicationServerKey = urlBase64ToUint8Array(vapidRes.publicKey);
      const existing = await swRef.current.pushManager.getSubscription();
      if (existing) {
        // A subscription created under a previous VAPID key can never be
        // signed by the current server key. Recreate it instead of silently
        // looping forever with a dead endpoint.
        if (hasMatchingApplicationServerKey(existing, applicationServerKey)) {
          await registerSubscription(existing);
          return existing;
        }
        await existing.unsubscribe().catch(() => {});
      }

      const newSub = await swRef.current.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
      await registerSubscription(newSub);
      return newSub;
    } catch (err) {
      console.error("Push subscribe failed:", err);
      return null;
    }
  }, [permission, getAuthHeaders, registerSubscription]);

  const unsubscribeFromPush = useCallback(async () => {
    if (!swRef.current) return;
    try {
      const sub = await swRef.current.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: getAuthHeaders(),
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
    } catch (err) {
      console.error("Push unsubscribe failed:", err);
    }
  }, [getAuthHeaders]);

  const requestPermission = useCallback(async () => {
    if (!supported) return "denied";
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      await subscribeToPush();
    }
    return result;
  }, [supported, subscribeToPush]);

  const showNotification = useCallback((title: string, body: string, chatId?: string, icon?: string) => {
    if (permission !== "granted") return;
    const payload = { title, body, icon, chatId };
    if (swRef.current?.active) {
      swRef.current.active.postMessage({ type: "SHOW_NOTIFICATION", ...payload });
    }
  }, [permission]);

  return { permission, supported, requestPermission, showNotification, subscribeToPush, unsubscribeFromPush };
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const base64Clean = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64Clean);
  return new Uint8Array([...rawData].map((c) => c.charCodeAt(0)));
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function hasMatchingApplicationServerKey(subscription: PushSubscription, expected: Uint8Array): boolean {
  const current = subscription.options?.applicationServerKey;
  // Not every browser exposes the key. If it is unavailable, registering the
  // subscription is still safe and the server will prune it if it is dead.
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === expected.length && bytes.every((value, index) => value === expected[index]);
}