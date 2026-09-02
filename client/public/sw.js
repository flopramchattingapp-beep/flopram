self.addEventListener("push", (event) => {
  if (!event.data) return;
  const data = event.data.json();
  const options = {
    body: data.body,
    icon: data.icon || "/logo.png",
    badge: "/logo.png",
    vibrate: [200, 100, 200],
    data: {
      chatId: data.chatId,
      url: `/chat?chatId=${data.chatId}`,
    },
    actions: [
      { action: "reply", title: "Reply" },
      { action: "dismiss", title: "Dismiss" },
    ],
    requireInteraction: data.priority === "high",
    tag: data.chatId,
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(data.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") return;

  const chatId = event.notification.data?.chatId;
  const url = chatId ? `/chat?chatId=${chatId}` : "/chat";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.postMessage({ type: "open-chat", chatId });
          return client.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});

self.addEventListener("notificationclose", (event) => {
  // Notification dismissed - could track for analytics
});

self.addEventListener("sync", (event) => {
  if (event.tag === "send-messages") {
    event.waitUntil(sendPendingMessages());
  }
});

async function sendPendingMessages() {
  try {
    const db = await openDB();
    const tx = db.transaction("outbox", "readwrite");
    const store = tx.objectStore("outbox");
    const messages = await store.getAll();

    for (const msg of messages) {
      try {
        await fetch("/api/messages/" + msg.chatId, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(msg.data),
        });
        await store.delete(msg.id);
      } catch (err) {
        console.error("Failed to send pending message:", err);
      }
    }
  } catch (err) {
    console.error("Sync failed:", err);
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("flopram-outbox", 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains("outbox")) {
        db.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Queue message for background sync
self.addEventListener("message", (event) => {
  if (event.data?.type === "queue-message") {
    queueMessage(event.data.chatId, event.data.data);
  }
});

async function queueMessage(chatId: string, data: any) {
  const db = await openDB();
  const tx = db.transaction("outbox", "readwrite");
  const store = tx.objectStore("outbox");
  await store.add({ chatId, data, timestamp: Date.now() });

  // Register for background sync
  try {
    await self.registration.sync.register("send-messages");
  } catch (err) {
    console.warn("Background sync not available:", err);
  }
}