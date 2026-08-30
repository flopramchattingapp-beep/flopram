self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener("push", (event) => {
  const data = event.data?.json() || {};
  const title = data.title || "Flopram";
  const body = data.body || "New message";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: data.icon || "/logo.png",
      badge: "/logo.png",
      tag: data.chatId || "flopram",
      renotify: true,
      data: { chatId: data.chatId, messageId: data.messageId },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const chatId = event.notification.data?.chatId;
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin)) {
          client.focus();
          if (chatId) {
            client.postMessage({ type: "OPEN_CHAT", chatId });
          }
          return;
        }
      }
      clients.openWindow(chatId ? `/?chatId=${chatId}` : "/");
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SHOW_NOTIFICATION") {
    const { title, body, icon, chatId, messageId } = event.data;
    if (self.registration.showNotification) {
      event.waitUntil(
        self.registration.showNotification(title, {
          body,
          icon: icon || "/logo.png",
          badge: "/logo.png",
          tag: chatId || "flopram",
          renotify: true,
          data: { chatId, messageId },
        })
      );
    }
  }
});
