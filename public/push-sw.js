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
    readable(alert).then((shown) =>
      self.registration.showNotification(shown.title || "Neotes", {
        body: shown.body || "",
        tag: alert.tag,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
      }),
    ),
  );
});

// A Private Account's reminders arrive locked (src/lib/lock.ts, lockAlert). The key is in this
// browser's own database; without it, only "You have a reminder" shows.
const LOCKED = "enc1:";
const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

function heldKeys() {
  return new Promise((done) => {
    const request = indexedDB.open("neotes-lock", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("keys", { keyPath: "userId" });
    request.onerror = () => done([]);
    request.onsuccess = () => {
      const database = request.result;
      const all = database
        .transaction("keys", "readonly")
        .objectStore("keys")
        .getAll();
      all.onsuccess = () => {
        done(all.result);
        database.close();
      };
      all.onerror = () => {
        done([]);
        database.close();
      };
    };
  });
}

async function readable(alert) {
  if (typeof alert.title !== "string" || !alert.title.startsWith(LOCKED))
    return alert;
  const fallback = {
    title: "You have a reminder",
    body: "Open Neotes to see it.",
  };
  try {
    const [, keyId, iv, data] = alert.title.split(":");
    const held = (await heldKeys()).find((one) => one.keyId === keyId);
    if (!held) return fallback;
    const base = await crypto.subtle.importKey("raw", held.key, "HKDF", false, [
      "deriveKey",
    ]);
    const key = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new Uint8Array(0),
        info: new TextEncoder().encode("neotes alerts"),
      },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
    const bytes = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: fromBase64(iv),
        additionalData: new TextEncoder().encode("neotes alert"),
      },
      key,
      fromBase64(data),
    );
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return fallback;
  }
}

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
