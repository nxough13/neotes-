import { expect, test } from "vitest";
import type { Note } from "./db";
import type { Task } from "./planner";
import {
  fireTime,
  isMissed,
  nextDay,
  nextDue,
  parseWhen,
  ringing,
} from "./reminders";

// Tuesday, December 22, 2026, 10:00 AM.
const NOW = new Date(2026, 11, 22, 10, 0);
const note = { id: "n1", title: "Chores" } as Note;
const task = (changes: Partial<Task>): Task => ({
  note,
  path: [0, 0],
  text: "Call mom",
  checked: false,
  day: "2026-12-22",
  start: 10 * 60 + 30,
  minutes: 60,
  remind: 0,
  repeat: null,
  snooze: null,
  ...changes,
});

test("plain words become a day and time", () => {
  expect(parseWhen("tomorrow 6pm", NOW)).toMatchObject({
    due: "2026-12-23T18:00",
    repeat: null,
  });
  expect(parseWhen("fri 9am", NOW)?.due).toBe("2026-12-25T09:00");
  expect(parseWhen("dec 28", NOW)?.due).toBe("2026-12-28");
  expect(parseWhen("in 2 hours", NOW)?.due).toBe("2026-12-22T12:00");
  expect(parseWhen("8am", NOW)?.due).toBe("2026-12-23T08:00");
  expect(parseWhen("3pm", NOW)?.due).toBe("2026-12-22T15:00");
  expect(parseWhen("blah", NOW)).toBeNull();
});

test("every ... sets a repeat", () => {
  expect(parseWhen("every monday 8am", NOW)).toMatchObject({
    due: "2026-12-28T08:00",
    repeat: "weekly",
  });
  expect(parseWhen("every day 7pm", NOW)).toMatchObject({
    due: "2026-12-22T19:00",
    repeat: "daily",
  });
  expect(parseWhen("every weekday 6:30am", NOW)).toMatchObject({
    repeat: "weekdays",
  });
  expect(parseWhen("every 15th", NOW)).toMatchObject({
    due: "2027-01-15",
    repeat: "monthly",
  });
  expect(parseWhen("every 25th 9am", NOW)).toMatchObject({
    due: "2026-12-25T09:00",
    repeat: "monthly",
  });
});

test("repeats land on the right next day", () => {
  expect(nextDay("2026-12-25", "weekdays")).toBe("2026-12-28");
  expect(nextDay("2027-01-31", "monthly")).toBe("2027-02-28");
  expect(nextDay("2026-12-22", "weekly")).toBe("2026-12-29");
  // A repeat missed for days skips to the next one after today.
  expect(nextDue("2026-12-01T08:00", "daily", "2026-12-22")).toBe(
    "2026-12-23T08:00",
  );
});

test("reminders go off at the right time", () => {
  expect(fireTime(task({ remind: 10 }))).toEqual(
    new Date(2026, 11, 22, 10, 20),
  );
  expect(fireTime(task({ start: null }))).toEqual(new Date(2026, 11, 22, 9, 0));
  expect(fireTime(task({ remind: null }))).toBeNull();
  expect(fireTime(task({ snooze: "2026-12-22T11:00" }))).toEqual(
    new Date(2026, 11, 22, 11, 0),
  );
});

test("ringing lists reminders that went off and are not done", () => {
  const list = [
    task({ text: "later", remind: 0 }),
    task({ text: "soon", remind: 30 }),
    task({ text: "done", remind: 30, checked: true }),
    task({ text: "yesterday", day: "2026-12-21" }),
    task({ text: "snoozed", remind: 30, snooze: "2026-12-22T10:10" }),
  ];
  expect(ringing(list, NOW).map((one) => one.text)).toEqual([
    "yesterday",
    "soon",
  ]);
  expect(isMissed(list[3], NOW)).toBe(true);
  expect(isMissed(task({ remind: 32 }), NOW)).toBe(false);
});
