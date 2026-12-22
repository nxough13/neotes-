// Part of the phone app's service worker: shows reminders and class alerts sent by the server
// (worker/index.ts), even when Neotes is closed.
self.addEventListener("push", (event) => {
  let alert = {};
  try {
    alert = event.data ? event.data.json() : {};
  } catch {
    alert = { title: event.data ? event.data.text() : "Neotes" };
  }
  event.waitUntil(
    self.registration.showNotification(alert.title || "Neotes", {
      body: alert.body || "",
      tag: alert.tag,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
    }),
  );
});

// Tapping one opens Neotes, or brings it to the front.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((one) => "focus" in one);
        return open ? open.focus() : self.clients.openWindow("/");
      }),
  );
});
