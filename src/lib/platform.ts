import { isTauri } from "@tauri-apps/api/core";

/** The Android app: the same pages as the phone web app, with Android's own alerts and widget. */
export const android = isTauri() && /Android/i.test(navigator.userAgent);

/** The Windows app, with its tray, hotkeys, quick capture box and desktop widget. */
export const desktop = isTauri() && !android;
