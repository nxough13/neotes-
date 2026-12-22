import { expect, test } from "vitest";
import type { Note } from "./db";
import { toText } from "./noteText";
import {
  changeDay,
  classesOn,
  classesToAnnounce,
  clashes,
  newLesson,
  newSchedule,
  nextClass,
  scheduleDoc,
  scheduleIn,
  sessionsOn,
  shortName,
  withoutOldChanges,
  type Lesson,
  type Schedule,
} from "./schedule";

// December 21, 2026 is a Monday.
const MON = "2026-12-21";
const TUE = "2026-12-22";
const WED = "2026-12-23";

const bio: Lesson = {
  ...newLesson(8 * 60, [0, 2, 4]),
  id: "bio",
  subject: "Biology 101",
  end: 9 * 60 + 30,
  room: "Rm 204",
};
const comm: Lesson = {
  ...newLesson(9 * 60, [1, 3]),
  id: "comm",
  subject: "Purposive Comm",
  end: 10 * 60 + 30,
  room: "Rm 105",
  mode: "Online",
};
const pe: Lesson = {
  ...newLesson(9 * 60, [2]),
  id: "pe",
  subject: "PE 2",
  end: 10 * 60,
};

const make = (changes: Partial<Schedule> = {}): Schedule => ({
  ...newSchedule("classes", null, null),
  lessons: [bio, comm, pe],
  ...changes,
});
const noteOf = (schedule: Schedule, id = "s1"): Note =>
  ({
    id,
    type: "schedule",
    title: "1st Sem",
    content: scheduleDoc(schedule),
    deletedAt: null,
    conflictOf: null,
  }) as unknown as Note;

test("classes happen on their weekdays, by time", () => {
  expect(sessionsOn(make(), MON).map((one) => one.lesson.id)).toEqual(["bio"]);
  expect(sessionsOn(make(), WED).map((one) => one.lesson.id)).toEqual([
    "bio",
    "pe",
  ]);
  expect(sessionsOn(make(), "2026-12-27")).toEqual([]);
});

test("start and end dates are optional, and limit the weeks", () => {
  expect(sessionsOn(make({ starts: WED }), MON)).toEqual([]);
  expect(sessionsOn(make({ starts: WED }), WED)).toHaveLength(2);
  expect(sessionsOn(make({ ends: MON }), WED)).toEqual([]);
  expect(sessionsOn(make({ ends: MON }), MON)).toHaveLength(1);
});

test("one day can be cancelled or moved without changing other weeks", () => {
  let schedule = changeDay(make(), "comm", TUE, {
    cancelled: false,
    start: 600,
    end: 690,
    room: "Rm 210",
  });
  schedule = changeDay(schedule, "bio", WED, { cancelled: true });
  expect(sessionsOn(schedule, TUE)[0]).toMatchObject({
    start: 600,
    room: "Rm 210",
    cancelled: false,
  });
  expect(sessionsOn(schedule, "2026-12-29")[0]).toMatchObject({
    start: 540,
    room: "Rm 105",
    change: null,
  });
  expect(
    sessionsOn(schedule, WED).find((one) => one.lesson.id === "bio")?.cancelled,
  ).toBe(true);
  expect(
    sessionsOn(changeDay(schedule, "bio", WED, null), WED).every(
      (one) => !one.cancelled,
    ),
  ).toBe(true);
  expect(withoutOldChanges(schedule, "2027-06-01").changes).toEqual([]);
});

test("overlaps name the class and the day", () => {
  expect(
    clashes(make(), bio).map(({ lesson, day }) => [lesson.id, day]),
  ).toEqual([["pe", 2]]);
  expect(clashes(make(), { ...pe, start: 9 * 60 + 30 })).toEqual([]);
});

test("short names come from the first word", () => {
  expect(shortName(bio)).toBe("BIOL");
  expect(shortName(pe)).toBe("PE");
  expect(shortName({ ...bio, short: "bio" })).toBe("BIO");
});

test("the Planner shows classes only from schedules that allow it", () => {
  expect(classesOn([noteOf(make())], WED)).toHaveLength(2);
  expect(classesOn([noteOf(make({ inPlanner: false }))], WED)).toEqual([]);
  expect(classesOn([{ ...noteOf(make()), deletedAt: 1 } as Note], WED)).toEqual(
    [],
  );
});

test("the next class skips cancelled and finished ones", () => {
  const notes = [noteOf(changeDay(make(), "bio", WED, { cancelled: true }))];
  expect(nextClass(notes, new Date(2026, 11, 23, 7, 0))?.lesson.id).toBe("pe");
  expect(nextClass(notes, new Date(2026, 11, 23, 11, 0))).toMatchObject({
    day: "2026-12-24",
    lesson: { id: "comm" },
  });
});

test("a notification goes out 30 minutes before, once, and only when turned on", () => {
  const notes = [noteOf(make())];
  const at = (hour: number, minute: number) =>
    new Date(2026, 11, 21, hour, minute);
  expect(classesToAnnounce(notes, at(7, 29), new Set())).toEqual([]);
  const due = classesToAnnounce(notes, at(7, 30), new Set());
  expect(due.map((one) => one.lesson.id)).toEqual(["bio"]);
  expect(
    classesToAnnounce(notes, at(7, 45), new Set(["s1/bio/2026-12-21"])),
  ).toEqual([]);
  expect(classesToAnnounce(notes, at(8, 0), new Set())).toEqual([]);
  expect(
    classesToAnnounce([noteOf(make({ notify: false }))], at(7, 30), new Set()),
  ).toEqual([]);
  const cancelled = [
    noteOf(changeDay(make(), "bio", MON, { cancelled: true })),
  ];
  expect(classesToAnnounce(cancelled, at(7, 30), new Set())).toEqual([]);
});

test("a schedule survives saving and exports as text", () => {
  const schedule = make({ starts: MON });
  expect(scheduleIn(scheduleDoc(schedule))).toEqual(schedule);
  expect(toText(scheduleDoc(schedule), "txt").split("\n")[1]).toBe(
    "PURP Purposive Comm: Tue, Thu, 9:00 AM to 10:30 AM, Rm 105, Online",
  );
});
