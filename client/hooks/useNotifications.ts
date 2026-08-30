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

  const subscribeToPush = useCallback(async () => {
    if (!swRef.current || permission !== "granted") return null;
    try {
      const existing = await swRef.current.pushManager.getSubscription();
      if (existing) return existing;
      const vapidRes = await fetch("/api/push/vapid-public-key", { headers: getAuthHeaders() }).then((r) => r.json());
      if (!vapidRes.publicKey) return null;
      const newSub = await swRef.current.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidRes.publicKey) as BufferSource,
      });
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          endpoint: newSub.endpoint,
          p256dh: Array.from(new Uint8Array(newSub.getKey("p256dh")!)),
          auth: Array.from(new Uint8Array(newSub.getKey("auth")!)),
        }),
      });
      return newSub;
    } catch (err) {
      console.error("Push subscribe failed:", err);
      return null;
    }
  }, [permission, getAuthHeaders]);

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