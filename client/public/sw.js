self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  const notification = parseNotification(event.data);
  if (!notification) return;
  event.waitUntil(showNotification(notification));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "dismiss") return;

  const chatId = event.notification.data?.chatId;
  const targetUrl = event.notification.data?.url || getChatUrl(chatId);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clientList) => {
      const appClient = clientList.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      if (appClient) {
        if ("navigate" in appClient) await appClient.navigate(targetUrl);
        appClient.postMessage({ type: "open-chat", chatId });
        return appClient.focus();
      }

      return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("sync", (event) => {
  if (event.tag === "send-messages") {
    event.waitUntil(sendPendingMessages());
  }
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SHOW_NOTIFICATION") {
    event.waitUntil(showNotification(event.data));
    return;
  }

  if (event.data?.type === "queue-message") {
    event.waitUntil(
      queueMessage(event.data.chatId, event.data.data, event.data.authToken).catch(async (error) => {
        console.error("Could not queue message:", error);
        if (event.source && "postMessage" in event.source) {
          event.source.postMessage({ type: "queue-message-error", message: error.message });
        }
      })
    );
  }
});

function parseNotification(pushData) {
  if (!pushData) return null;
  try {
    const data = pushData.json();
    return data && typeof data === "object" ? data : null;
  } catch (error) {
    console.error("Could not parse push notification:", error);
    return null;
  }
}

function getChatUrl(chatId) {
  return chatId
    ? `/chat?chatId=${encodeURIComponent(String(chatId))}`
    : "/chat";
}

function showNotification(data) {
  const chatId = data.chatId ? String(data.chatId) : null;
  const callId = data.callId ? String(data.callId) : null;
  const senderImage = typeof data.icon === "string" && /^https:\/\//i.test(data.icon)
    ? data.icon
    : undefined;
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    // Keep Flopram's own mark in the notification's leading icon slot.
    // The sender avatar is shown as the larger image instead of replacing the brand.
    icon: "/logo.png",
    badge: "/logo.png",
    ...(senderImage ? { image: senderImage } : {}),
    data: {
      chatId,
      callId,
      type: data.type || "message",
      url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : (
        data.type === "update_available" ? "/download" : getChatUrl(chatId)
      ),
    },
    // A call alert must not replace a message alert for the same chat (and
    // vice versa), so tag calls by call id and messages by conversation.
    tag: callId || chatId || `${data.type || "flopram"}-${String(data.body || data.title || "").slice(0, 80)}`,
    renotify: Boolean(chatId || callId || data.type === "post" || data.type === "admin_announcement" || data.type === "update_available"),
    requireInteraction: data.priority === "high",
  };

  return self.registration.showNotification(
    typeof data.title === "string" && data.title ? data.title : "Flopram",
    options
  );
}

async function sendPendingMessages() {
  const db = await openDB();
  try {
    const readTx = db.transaction("outbox", "readonly");
    const readComplete = transactionDone(readTx);
    const messages = await requestToPromise(readTx.objectStore("outbox").getAll());
    await readComplete;

    for (const message of messages) {
      const headers = { "Content-Type": "application/json" };
      if (message.authToken) headers.Authorization = `Bearer ${message.authToken}`;

      const response = await fetch(`/api/messages/${encodeURIComponent(message.chatId)}`, {
        method: "POST",
        headers,
        body: JSON.stringify(message.data),
      });

      if (!response.ok) {
        throw new Error(`Sending a queued message failed with status ${response.status}`);
      }

      const deleteTx = db.transaction("outbox", "readwrite");
      deleteTx.objectStore("outbox").delete(message.id);
      await transactionDone(deleteTx);
    }
  } finally {
    db.close();
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("flopram-outbox", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("outbox")) {
        db.createObjectStore("outbox", { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open message outbox"));
    request.onblocked = () => reject(new Error("Message outbox upgrade is blocked"));
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB transaction aborted"));
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB transaction failed"));
  });
}

async function queueMessage(chatId, data, authToken) {
  if (typeof chatId !== "string" || !chatId) {
    throw new Error("A chat ID is required to queue a message");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Message data must be an object");
  }
  if (typeof authToken !== "string" || !authToken) {
    throw new Error("An authentication token is required to queue a message");
  }
  if (!self.registration.sync || typeof self.registration.sync.register !== "function") {
    throw new Error("Background sync is not available in this browser");
  }

  const db = await openDB();
  try {
    const tx = db.transaction("outbox", "readwrite");
    tx.objectStore("outbox").add({
      chatId,
      data,
      authToken,
      timestamp: Date.now(),
    });
    await transactionDone(tx);
  } finally {
    db.close();
  }

  await self.registration.sync.register("send-messages");
}
