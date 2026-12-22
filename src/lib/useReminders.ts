import { useEffect, useRef } from "react";
import { notify } from "./classAlerts";
import { dueText, toDue } from "./dates";
import { editTask, type Task } from "./planner";
import { isMissed, reminderKey, ringing } from "./reminders";

const SENT_KEY = "neotes-reminders-sent";
const CHECK_EVERY_MS = 20_000;
const KEEP = 300;

function loadSent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function reminderText(task: Task, now: Date) {
  const due = task.day ? dueText(toDue(task.day, task.start)) : "";
  return {
    title: isMissed(task, now) ? `Missed: ${task.text}` : task.text,
    body: `${task.start === null ? "Due" : "At"} ${due}${task.note.title ? ` · ${task.note.title}` : ""}`,
  };
}

/**
 * Sends a Windows notification when a to-do's reminder goes off, once each, and brings
 * done repeating to-dos back on their next day. Runs while Neotes runs.
 */
export function useReminders(tasks: Task[]) {
  const latest = useRef(tasks);
  latest.current = tasks;

  useEffect(() => {
    const check = () => {
      const now = new Date();
      // Ticked in the page: a repeating one comes back unticked on its next day.
      for (const task of latest.current) {
        if (task.checked && task.repeat && task.day)
          void editTask(task, { checked: true }).catch(console.error);
      }
      const sent = loadSent();
      const fresh = ringing(latest.current, now).filter(
        (task) => !sent.includes(reminderKey(task)),
      );
      if (fresh.length === 0) return;
      // After a long time away, one notification for all the missed ones.
      const missed = fresh.filter((task) => isMissed(task, now));
      if (missed.length > 2) {
        notify(
          `${missed.length} missed reminders`,
          missed
            .map((task) => task.text)
            .slice(0, 4)
            .join(", "),
        ).catch(console.error);
      } else {
        missed.forEach((task) => {
          const { title, body } = reminderText(task, now);
          notify(title, body).catch(console.error);
        });
      }
      fresh
        .filter((task) => !isMissed(task, now))
        .forEach((task) => {
          const { title, body } = reminderText(task, now);
          notify(title, body).catch(console.error);
        });
      localStorage.setItem(
        SENT_KEY,
        JSON.stringify([...sent, ...fresh.map(reminderKey)].slice(-KEEP)),
      );
    };
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
}
