import { liveQuery } from "dexie";
import {
  cancel,
  isPermissionGranted,
  pending,
  requestPermission,
  Schedule,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { useSyncExternalStore } from "react";
import { db } from "./db";
import { readableNotes } from "./readable";
import { upcomingAlerts } from "./push";

/**
 * The Android app's to-do reminders and class alerts: the same ones the web app gets from the
 * server, but set on the phone itself, so they come even when Neotes is closed or offline.
 */

const KEY = "neotes-android-alerts";
/** Android keeps a limited number of alarms per app. */
const MOST = 60;

const listeners = new Set<() => void>();
const isOn = () => localStorage.getItem(KEY) !== "off";

export const useAndroidAlerts = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, isOn);

/** A number for each alert, the same every time, as Android needs. */
const idOf = (key: string) => {
  let hash = 7;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash) || 1;
};

let last = "";

async function plan() {
  const ours = (await pending()).map((one) => one.id);
  if (!isOn() || !(await isPermissionGranted())) {
    if (ours.length) await cancel(ours);
    last = "";
    return;
  }
  const alerts = upcomingAlerts(await readableNotes(), new Date()).slice(
    0,
    MOST,
  );
  const sign = JSON.stringify(alerts);
  if (sign === last) return;
  last = sign;
  if (ours.length) await cancel(ours);
  for (const alert of alerts)
    sendNotification({
      id: idOf(alert.key),
      // The white "n." in res/drawable-*/ic_stat_neotes.png. Not set in tauri.conf.json:
      // the notification plugin takes no settings there and stops the app if given any.
      icon: "ic_stat_neotes",
      title: alert.title,
      body: alert.body,
      schedule: Schedule.at(new Date(alert.at), false, true),
    });
}

let timer: ReturnType<typeof setTimeout> | undefined;
const planSoon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void plan().catch(console.error), 1500);
};

/** Turns alerts on or off. On asks Android for permission first. */
export async function setAndroidAlerts(on: boolean) {
  if (on && !(await isPermissionGranted())) {
    if ((await requestPermission()) !== "granted") return false;
  }
  localStorage.setItem(KEY, on ? "on" : "off");
  listeners.forEach((listener) => listener());
  last = "";
  planSoon();
  return true;
}

/** Call once at start. Alerts are on by default; Android asks for permission the first time. */
export function startAndroidAlerts() {
  void (async () => {
    if (isOn() && !(await isPermissionGranted())) await requestPermission();
    planSoon();
  })().catch(console.error);
  liveQuery(() => db.notes.toArray()).subscribe({
    next: planSoon,
    error: console.error,
  });
  document.addEventListener("visibilitychange", planSoon);
}
