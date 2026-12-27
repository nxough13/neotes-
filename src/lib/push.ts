import { isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { addDays, dayKey, timeText } from "./dates";
import { QUICK_ID, type Note } from "./db";
import { findTasks } from "./planner";
import { fireTime, reminderKey } from "./reminders";
import { hideAlertId, lockAlert, type HeldKey } from "./lock";
import { NOTIFY_BEFORE, scheduleIn, sessionsOn } from "./schedule";

/** The public half of the push key. The private half is a secret on Cloudflare (worker/index.ts). */
const PUSH_KEY =
  "BPWRq2_AEkJNsueJM9ifhVrFIE21ZLxwXjxWCw-GkHuyB7-GLipKMtcFcrVKDV0BsoLGEj79v4hil8RxVh8RrpI";
/** The phone app's server. The laptop app reaches it from outside. */
const SERVER = isTauri() ? "https://neotes.neotes.workers.dev" : "";
const DAYS_AHEAD = 14;
const SENT_KEY = "neotes-alerts-sent";

export type Alert = { key: string; at: number; title: string; body: string };

/**
 * Reminders and class alerts for the next two weeks, for phones to get even when Neotes is
 * closed. Archived neotes and those in the Trash have none, as on the laptop.
 */
export function upcomingAlerts(notes: Note[], now: Date): Alert[] {
  const until = now.getTime() + DAYS_AHEAD * 86_400_000;
  const shared = notes.filter(
    (note) => !note.deviceOnly && note.id !== QUICK_ID,
  );
  const alerts: Alert[] = [];
  for (const task of findTasks(shared)) {
    const at = fireTime(task)?.getTime();
    if (task.checked || !at || at <= now.getTime() || at > until) continue;
    // Not "Today" or "Tomorrow": the words are written now and read later.
    const day = new Date(`${task.day}T00:00`).toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    alerts.push({
      key: reminderKey(task),
      at,
      title: task.text,
      body: `${task.start === null ? `Due ${day}` : `At ${timeText(task.start)}, ${day}`}${task.note.title ? ` · ${task.note.title}` : ""}`,
    });
  }
  const today = dayKey(now);
  for (const note of shared) {
    if (
      note.type !== "schedule" ||
      note.deletedAt ||
      note.archivedAt ||
      note.conflictOf
    )
      continue;
    const schedule = scheduleIn(note.content);
    if (!schedule.notify) continue;
    for (let ahead = 0; ahead <= DAYS_AHEAD; ahead++) {
      const day = addDays(today, ahead);
      for (const one of sessionsOn(schedule, day)) {
        if (one.cancelled) continue;
        const start = new Date(`${day}T00:00`);
        start.setMinutes(one.start - NOTIFY_BEFORE);
        const at = start.getTime();
        if (at <= now.getTime() || at > until) continue;
        const where = [one.room, one.lesson.mode].filter(Boolean).join(" · ");
        alerts.push({
          key: `${note.id}/${one.lesson.id}/${day}@${one.start}`,
          at,
          title: `${one.lesson.subject || "Class"} in ${NOTIFY_BEFORE} min`,
          body: `${timeText(one.start)} to ${timeText(one.end)}${where ? ` · ${where}` : ""}`,
        });
      }
    }
  }
  return alerts.sort((a, b) => a.at - b.at);
}

/** Only the time stays readable: the server needs it to send the reminder on time. */
const lockedAlert = async (held: HeldKey, alert: Alert): Promise<Alert> => ({
  key: await hideAlertId(held, alert.key),
  at: alert.at,
  title: await lockAlert(held, { title: alert.title, body: alert.body }),
  body: "",
});

const call = (path: string, method: string, token: string, body: unknown) =>
  fetch(`${SERVER}/api/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout?.(10_000),
  }).then((response) => {
    if (!response.ok)
      throw new Error(`The alert server said ${response.status}`);
  });

/** Sends the coming alerts when they changed since the last time. Runs after each sync, on every device. */
export async function sendAlerts(
  notes: Note[],
  userId: string,
  token: string,
  /** A Private Account's key: the server then gets the reminders locked, with hashed ids. */
  held: HeldKey | null = null,
) {
  const alerts = upcomingAlerts(notes, new Date());
  // A new lock sends them again, so no readable copy stays on the server.
  const sent = `${userId}:${held?.keyId ?? ""}:${JSON.stringify(alerts)}`;
  if (localStorage.getItem(SENT_KEY) === sent) return;
  await call("alerts", "PUT", token, {
    alerts: held
      ? await Promise.all(alerts.map((one) => lockedAlert(held, one)))
      : alerts,
    // Also deletes the ones already sent, which still hold readable text.
    locked: Boolean(held),
  });
  localStorage.setItem(SENT_KEY, sent);
}

/** Notifications from the server: only in the phone app, where the browser can get them. */
export const pushPossible = () =>
  !isTauri() &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

export type PushState = "off" | "on" | "blocked" | "unavailable";

const listeners = new Set<() => void>();
let pushState: PushState = pushPossible()
  ? Notification.permission === "denied"
    ? "blocked"
    : "off"
  : "unavailable";
const setPushState = (next: PushState) => {
  pushState = next;
  listeners.forEach((listener) => listener());
};

if (pushPossible())
  void navigator.serviceWorker.ready
    .then((registration) => registration.pushManager.getSubscription())
    .then((subscription) => {
      if (subscription && Notification.permission === "granted")
        setPushState("on");
    })
    .catch(() => {});

export const usePushState = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pushState,
  );

const keyBytes = (base64: string) => {
  const raw = atob(base64.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

/** Asks to show notifications, and tells the server where to send them. */
export async function turnOnPush(token: string) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    setPushState(permission === "denied" ? "blocked" : "off");
    return;
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(PUSH_KEY),
    }));
  await call("subscribe", "POST", token, subscription.toJSON());
  setPushState("on");
}

/** The browser's own sign-up for notifications, if this phone has one. */
const signedUpHere = async () =>
  pushPossible()
    ? ((await (
        await navigator.serviceWorker.getRegistration()
      )?.pushManager.getSubscription()) ?? null)
    : null;

/**
 * Before signing out: this phone gets no more of the account's reminders. With `comingBack` the
 * phone's own part stays, so signing in again brings them back without asking.
 */
export async function leavePush(token: string | null, comingBack: boolean) {
  // Holds the reminders' words, and an account that comes back has to send its reminders again.
  forgetSentAlerts();
  const subscription = await signedUpHere();
  if (!subscription) return;
  const told =
    token !== null &&
    (await call("unsubscribe", "POST", token, {
      endpoint: subscription.endpoint,
    }).then(
      () => true,
      () => false,
    ));
  if (told && comingBack) return;
  // Also when the server could not be told: nothing it sends can arrive any more.
  await subscription.unsubscribe();
  setPushState("off");
}

export const forgetSentAlerts = () => localStorage.removeItem(SENT_KEY);

/** After signing in: a phone with notifications on gets them for this account. */
export async function rejoinPush(token: string) {
  const subscription = await signedUpHere();
  if (!subscription || Notification.permission !== "granted") return;
  await call("subscribe", "POST", token, subscription.toJSON());
  setPushState("on");
}

export async function turnOffPush(token: string) {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    await call("unsubscribe", "POST", token, {
      endpoint: subscription.endpoint,
    }).catch(console.error);
    await subscription.unsubscribe();
  }
  setPushState("off");
}
