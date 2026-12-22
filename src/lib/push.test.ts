import { expect, test } from "vitest";
import type { Note } from "./db";
import { upcomingAlerts } from "./push";
import { newSchedule, scheduleDoc } from "./schedule";

const note = (fields: Partial<Note>): Note => ({
  id: crypto.randomUUID(),
  type: "todo",
  title: "",
  content: null,
  color: null,
  pinned: false,
  tags: [],
  createdAt: 1,
  updatedAt: 2,
  deletedAt: null,
  ...fields,
});

const todo = (text: string, due: string, remind: number) => ({
  type: "doc",
  content: [
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false, due, remind },
          content: [{ type: "paragraph", content: [{ type: "text", text }] }],
        },
      ],
    },
  ],
});

// Tuesday 22 December 2026, 8:00.
const now = new Date(2026, 11, 22, 8, 0);

test("reminders and class alerts to come, none from archived neotes", () => {
  const schedule = {
    ...newSchedule("classes", null, null),
    lessons: [
      {
        id: "bio",
        subject: "Biology",
        short: "",
        days: [2 as const],
        start: 10 * 60,
        end: 11 * 60,
        room: "R2",
        teacher: "",
        mode: "",
        color: "blue" as const,
        links: [],
      },
    ],
  };
  const alerts = upcomingAlerts(
    [
      note({
        title: "Chores",
        content: todo("Laundry", "2026-12-22T15:00", 10),
      }),
      note({ content: todo("Old one", "2026-12-22T07:00", 0) }),
      note({ content: todo("Resting", "2026-12-23T09:00", 0), archivedAt: 5 }),
      note({
        type: "schedule",
        title: "Classes",
        content: scheduleDoc(schedule),
      }),
    ],
    now,
  );
  expect(alerts[0]).toMatchObject({
    at: new Date(2026, 11, 22, 14, 50).getTime(),
    title: "Laundry",
    body: "At 3:00 PM, Tue, Dec 22 · Chores",
  });
  // Wednesdays: the 23rd and 30th, 9:30 each.
  expect(
    alerts.slice(1).map((one) => [one.title, new Date(one.at).getDate()]),
  ).toEqual([
    ["Biology in 30 min", 23],
    ["Biology in 30 min", 30],
  ]);
  expect(alerts).toHaveLength(3);
});
