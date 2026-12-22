import * as chrono from "chrono-node";
import {
  addDays,
  addMonths,
  clockText,
  dayKey,
  parseDay,
  parseDue,
  toDue,
} from "./dates";
import { taskKey, type Task } from "./planner";

/** How a to-do comes back after it is done. */
export const repeats = {
  daily: "Every day",
  weekdays: "Every weekday (Mon to Fri)",
  weekly: "Every week",
  monthly: "Every month",
} as const;
export type Repeat = keyof typeof repeats;

/** Minutes before the time. For a to-do with only a day, any reminder comes at 9 AM that day. */
export const remindOptions: [minutes: number, label: string][] = [
  [0, "At the time"],
  [10, "10 minutes before"],
  [30, "30 minutes before"],
  [60, "1 hour before"],
  [24 * 60, "1 day before"],
];
export const MORNING = 9 * 60;
export const DEFAULT_REMIND = 0;

const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes();
const at = (day: string, minute: number) => {
  const date = parseDay(day);
  date.setHours(0, minute, 0, 0);
  return date;
};
/** "2026-12-22T18:05" for a Date, in local time. */
export const localStamp = (date: Date) => toDue(dayKey(date), minuteOf(date));

/** When the reminder goes off, or null when it has none. */
export function fireTime(task: Task): Date | null {
  if (task.remind === null || !task.day) return null;
  if (task.snooze) {
    const { day, start } = parseDue(task.snooze);
    return at(day, start ?? MORNING);
  }
  if (task.start === null) return at(task.day, MORNING);
  return at(task.day, task.start - task.remind);
}

export const reminderKey = (task: Task) =>
  `${taskKey(task)}@${task.day}T${task.start}|${task.snooze ?? ""}`;

/** Reminders that have gone off and are not done yet, oldest first. Missed ones included. */
export function ringing(tasks: Task[], now: Date): Task[] {
  return tasks
    .filter(
      (task) =>
        !task.checked &&
        (fireTime(task)?.getTime() ?? Infinity) <= now.getTime(),
    )
    .sort((a, b) => fireTime(a)!.getTime() - fireTime(b)!.getTime());
}

/** A reminder is missed when it went off while Neotes was closed: more than 5 minutes ago. */
export const isMissed = (task: Task, now: Date) =>
  now.getTime() - (fireTime(task)?.getTime() ?? 0) > 5 * 60_000;

/** The day after `day` that the repeat lands on. */
export function nextDay(day: string, repeat: Repeat): string {
  switch (repeat) {
    case "daily":
      return addDays(day, 1);
    case "weekly":
      return addDays(day, 7);
    case "monthly": {
      // The 31st comes back on the last day of shorter months, and returns to the 31st after.
      const wanted = Number(day.slice(8));
      const next = addMonths(day.slice(0, 7) + "-01", 1);
      const last = Number(addDays(addMonths(next, 1), -1).slice(8));
      return `${next.slice(0, 8)}${String(Math.min(wanted, last)).padStart(2, "0")}`;
    }
    case "weekdays": {
      let next = addDays(day, 1);
      while ([0, 6].includes(parseDay(next).getDay())) next = addDays(next, 1);
      return next;
    }
  }
}

/** The next time a repeating to-do is due, after today. Missed ones skip ahead. */
export function nextDue(due: string, repeat: Repeat, today: string): string {
  const { day, start } = parseDue(due);
  let next = nextDay(day, repeat);
  while (next <= today) next = nextDay(next, repeat);
  return toDue(next, start);
}

export type Parsed = { due: string; repeat: Repeat | null; text: string };

const weekdays = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

/**
 * Plain words to a time: "tomorrow 6pm", "fri 9am", "dec 28", "in 2 hours",
 * "every monday 8am", "every day 7pm", "every weekday 6:30am", "every 15th".
 */
export function parseWhen(input: string, now: Date): Parsed | null {
  let words = input.trim().toLowerCase();
  if (!words) return null;
  let repeat: Repeat | null = null;
  const every = /^(?:every|each)\s+(\S+)\s*/.exec(words);
  if (every) {
    const what = every[1];
    words = words.slice(every[0].length);
    if (what === "day" || what === "daily") repeat = "daily";
    else if (what === "weekday" || what === "weekdays") repeat = "weekdays";
    else if (what === "week") repeat = "weekly";
    else if (what === "month") repeat = "monthly";
    else if (weekdays.some((day) => day.startsWith(what) && what.length >= 3)) {
      repeat = "weekly";
      words = `${what} ${words}`;
    } else if (/^\d{1,2}(st|nd|rd|th)$/.test(what)) {
      repeat = "monthly";
      const date = Number.parseInt(what, 10);
      if (date < 1 || date > 31) return null;
      const month =
        now.getDate() > date
          ? addMonths(dayKey(now).slice(0, 7) + "-01", 1)
          : dayKey(now);
      words = `${month.slice(0, 8)}${String(date).padStart(2, "0")} ${words}`;
    } else return null;
  }
  if (!words.trim()) {
    // "every day" alone starts today.
    return repeat ? { due: dayKey(now), repeat, text: input.trim() } : null;
  }
  const [found] = chrono.parse(words, now, { forwardDate: true });
  if (!found) return null;
  const date = found.start.date();
  const hasTime = found.start.isCertain("hour");
  // A time alone that has passed today means tomorrow.
  let day = dayKey(date);
  if (
    hasTime &&
    !found.start.isCertain("day") &&
    !found.start.isCertain("weekday") &&
    date < now &&
    !repeat
  ) {
    day = addDays(day, 1);
  }
  if (repeat === "weekdays") {
    while ([0, 6].includes(parseDay(day).getDay())) day = addDays(day, 1);
  }
  return {
    due: toDue(day, hasTime ? minuteOf(date) : null),
    repeat,
    text: found.text,
  };
}

/** "6:00 PM" style clock for the snooze button labels. */
export const snoozeOptions = (now: Date): [label: string, until: string][] => {
  const today = dayKey(now);
  const plus = (minutes: number) =>
    localStamp(new Date(now.getTime() + minutes * 60_000));
  return [
    ["10 min", plus(10)],
    ["1 hour", plus(60)],
    ["Tomorrow 9 AM", `${addDays(today, 1)}T${clockText(MORNING)}`],
  ];
};
