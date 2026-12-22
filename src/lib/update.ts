import { useSyncExternalStore } from "react";

/** The version of Neotes running now, from package.json. */
export const VERSION = __APP_VERSION__;

let ready = false;
let apply: (() => Promise<void>) | null = null;
const listeners = new Set<() => void>();

/**
 * The phone app keeps a saved copy so it opens without internet. A new version is fetched in the
 * background, and switches over when the person taps "Update". Checks again whenever Neotes comes
 * back to the front, because a phone keeps the installed app paused rather than opening it anew.
 */
export async function watchForUpdates() {
  const { registerSW } = await import("virtual:pwa-register");
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      ready = true;
      listeners.forEach((listener) => listener());
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        if (navigator.onLine) registration.update().catch(() => {});
      };
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      setInterval(check, 30 * 60_000);
    },
  });
}

export const updateNow = () => void apply?.();

export const useUpdateReady = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ready,
  );
