/* HYMN Team OS background notifications for installed Android/PWA clients. */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "HYMN Team update" }; }
  const title = String(data.title || "HYMN Team update").slice(0, 120);
  const options = {
    body: String(data.body || "Open your team workspace to review this update.").slice(0, 240),
    icon: "/assets/hymn-favicon.png",
    badge: "/assets/hymn-favicon.png",
    tag: String(data.tag || "hymn-team-update").slice(0, 100),
    renotify: false,
    data: { url: typeof data.url === "string" ? data.url : "/team?module=inbox" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || "/team?module=inbox", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && "navigate" in client) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
