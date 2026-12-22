import { useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { dayKey, timeText } from "./dates";
import type { Note } from "./db";
import { classesToAnnounce, sessionKey, type ClassTime } from "./schedule";

const SENT_KEY = "neotes-class-alerts";
const CHECK_EVERY_MS = 20_000;

/** Which classes were announced today, so each one is announced once even after a restart. */
function loadSent(today: string): Set<string> {
  try {
    const saved = JSON.parse(localStorage.getItem(SENT_KEY) ?? "{}");
    return new Set(saved.day === today ? saved.keys : []);
  } catch {
    return new Set();
  }
}

export function alertText(one: ClassTime, now: Date) {
  const minutes = one.start - (now.getHours() * 60 + now.getMinutes());
  const where = [one.room, one.lesson.mode].filter(Boolean).join(" · ");
  return {
    title: `${one.lesson.subject || "Class"} in ${minutes} min`,
    body: `${timeText(one.start)} to ${timeText(one.end)}${where ? ` · ${where}` : ""}`,
  };
}

/** A Windows notification, or a browser one in the test page. */
export async function notify(title: string, body: string) {
  if (isTauri()) {
    let allowed = await isPermissionGranted();
    if (!allowed) allowed = (await requestPermission()) === "granted";
    if (allowed) sendNotification({ title, body });
  } else if (
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    new Notification(title, { body });
  }
}

/** Notifies 30 minutes before each class, for schedules that have it turned on. Runs while Neotes runs. */
export function useClassAlerts(notes: Note[]) {
  const latest = useRef(notes);
  latest.current = notes;

  useEffect(() => {
    const check = () => {
      const now = new Date();
      const today = dayKey(now);
      const sent = loadSent(today);
      const due = classesToAnnounce(latest.current, now, sent);
      if (due.length === 0) return;
      for (const one of due) {
        sent.add(sessionKey(one));
        const { title, body } = alertText(one, now);
        notify(title, body).catch(console.error);
      }
      localStorage.setItem(
        SENT_KEY,
        JSON.stringify({ day: today, keys: [...sent] }),
      );
    };
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
}
