import type { JSONContent } from "@tiptap/react";
import { addDays, dayKey, parseDay } from "./dates";
import { isLive, type Note } from "./db";
import type { NoteColor } from "./noteTypes";

/** Monday is 0, Sunday is 6. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const weekdayNames = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
] as const;
export const weekdayOf = (day: string) =>
  ((parseDay(day).getDay() + 6) % 7) as Weekday;

/** One class, or shift, that happens every week on the same days. */
export type Lesson = {
  id: string;
  subject: string;
  /** "BIO". Empty means it is made from the subject. */
  short: string;
  days: Weekday[];
  /** Minutes from midnight. */
  start: number;
  end: number;
  room: string;
  teacher: string;
  /** "Face to face", "Online" or anything typed. */
  mode: string;
  color: NoteColor;
  /** Neotes about this class, such as a reviewer. */
  links: string[];
};

/** A change to one class on one day only. */
export type Change = {
  lessonId: string;
  day: string;
  cancelled: boolean;
  start?: number;
  end?: number;
  room?: string;
};

export const templates = {
  classes: {
    name: "Class schedule",
    hint: "Subjects, rooms, teachers, online or face to face",
    title: "1st Sem classes",
    words: {
      thing: "class",
      things: "classes",
      subject: "Subject",
      room: "Room",
      teacher: "Teacher",
    },
  },
  shifts: {
    name: "Work shifts",
    hint: "Shifts that repeat each week",
    title: "Work shifts",
    words: {
      thing: "shift",
      things: "shifts",
      subject: "Shift",
      room: "Place",
      teacher: "With",
    },
  },
  blank: {
    name: "Blank schedule",
    hint: "Any weekly routine",
    title: "My week",
    words: {
      thing: "event",
      things: "events",
      subject: "Name",
      room: "Place",
      teacher: "With",
    },
  },
};
export type Template = keyof typeof templates;

export type Schedule = {
  template: Template;
  /** Optional yyyy-mm-dd. Before it, and after `ends`, nothing happens. */
  starts: string | null;
  ends: string | null;
  /** A notification 30 minutes before every class. */
  notify: boolean;
  /** Classes appear in the Planner and on the Today strip. */
  inPlanner: boolean;
  lessons: Lesson[];
  changes: Change[];
};

export const NOTIFY_BEFORE = 30;

export const newSchedule = (
  template: Template,
  starts: string | null,
  ends: string | null,
): Schedule => ({
  template,
  starts,
  ends,
  notify: true,
  inPlanner: true,
  lessons: [],
  changes: [],
});

export const scheduleIn = (content: JSONContent | null): Schedule => {
  const node = content?.content?.find((one) => one.type === "schedule");
  return {
    ...newSchedule("classes", null, null),
    ...(node?.attrs as Partial<Schedule>),
  };
};

export const scheduleDoc = (schedule: Schedule): JSONContent => ({
  type: "doc",
  content: [{ type: "schedule", attrs: schedule }],
});

export const wordsFor = (schedule: Schedule) =>
  (templates[schedule.template] ?? templates.blank).words;

/** The short name on the timetable: the first word, cut to 4 letters. "Biology 101" is BIOL, "PE 2" is PE. */
export function shortName(lesson: Pick<Lesson, "short" | "subject">): string {
  if (lesson.short.trim()) return lesson.short.trim().toUpperCase();
  const first = lesson.subject.trim().split(/\s+/)[0] ?? "";
  return first.slice(0, 4).toUpperCase();
}

export const newLesson = (start = 8 * 60, days: Weekday[] = []): Lesson => ({
  id: crypto.randomUUID(),
  subject: "",
  short: "",
  days,
  start,
  end: start + 90,
  room: "",
  teacher: "",
  mode: "Face to face",
  color: "green",
  links: [],
});

/** One class on one day, with any change for that day already applied. */
export type Session = {
  lesson: Lesson;
  day: string;
  start: number;
  end: number;
  room: string;
  cancelled: boolean;
  /** Set when that day is different from the usual. */
  change: Change | null;
};

export const inTerm = (schedule: Schedule, day: string) =>
  (!schedule.starts || day >= schedule.starts) &&
  (!schedule.ends || day <= schedule.ends);

/** The day's classes, by time. Cancelled ones are included, marked. */
export function sessionsOn(schedule: Schedule, day: string): Session[] {
  if (!inTerm(schedule, day)) return [];
  const weekday = weekdayOf(day);
  return schedule.lessons
    .filter((lesson) => lesson.days.includes(weekday))
    .map((lesson) => {
      const change =
        schedule.changes.find(
          (one) => one.lessonId === lesson.id && one.day === day,
        ) ?? null;
      return {
        lesson,
        day,
        start: change?.start ?? lesson.start,
        end: change?.end ?? lesson.end,
        room: change?.room ?? lesson.room,
        cancelled: change?.cancelled ?? false,
        change,
      };
    })
    .sort((a, b) => a.start - b.start);
}

/** Sets or clears the change for one class on one day. */
export function changeDay(
  schedule: Schedule,
  lessonId: string,
  day: string,
  change: Omit<Change, "lessonId" | "day"> | null,
): Schedule {
  const others = schedule.changes.filter(
    (one) => !(one.lessonId === lessonId && one.day === day),
  );
  return {
    ...schedule,
    changes: change ? [...others, { lessonId, day, ...change }] : others,
  };
}

/** Other classes that share a day and some time with this one. */
export function clashes(
  schedule: Schedule,
  lesson: Lesson,
): { lesson: Lesson; day: Weekday }[] {
  return schedule.lessons.flatMap((other) =>
    other.id === lesson.id ||
    other.start >= lesson.end ||
    lesson.start >= other.end
      ? []
      : lesson.days
          .filter((day) => other.days.includes(day))
          .map((day) => ({ lesson: other, day })),
  );
}

/** Changes for days long gone are not needed. */
export function withoutOldChanges(schedule: Schedule, today: string): Schedule {
  const keepFrom = addDays(today, -60);
  return {
    ...schedule,
    changes: schedule.changes.filter((change) => change.day >= keepFrom),
  };
}

/** A session together with the neote it comes from. */
export type ClassTime = Session & { note: Note };

/** Classes from every schedule that shows them in the Planner. */
export function classesOn(
  notes: Note[],
  day: string,
  all = false,
): ClassTime[] {
  return notes
    .filter(
      (note) => note.type === "schedule" && isLive(note) && !note.conflictOf,
    )
    .flatMap((note) => {
      const schedule = scheduleIn(note.content);
      if (!all && !schedule.inPlanner) return [];
      return sessionsOn(schedule, day).map((session) => ({ ...session, note }));
    })
    .sort((a, b) => a.start - b.start);
}

const minuteOf = (date: Date) => date.getHours() * 60 + date.getMinutes();

/** The next class that is not cancelled, today or in the next week. */
export function nextClass(notes: Note[], now: Date): ClassTime | null {
  const today = dayKey(now);
  for (let ahead = 0; ahead < 8; ahead++) {
    const day = addDays(today, ahead);
    const found = classesOn(notes, day).find(
      (one) => !one.cancelled && (ahead > 0 || one.end > minuteOf(now)),
    );
    if (found) return found;
  }
  return null;
}

export const sessionKey = (one: ClassTime) =>
  `${one.note.id}/${one.lesson.id}/${one.day}`;

/** Classes that start within 30 minutes and have not been announced yet. */
export function classesToAnnounce(
  notes: Note[],
  now: Date,
  announced: Set<string>,
): ClassTime[] {
  const minute = minuteOf(now);
  return notes
    .filter(
      (note) => note.type === "schedule" && isLive(note) && !note.conflictOf,
    )
    .flatMap((note) => {
      const schedule = scheduleIn(note.content);
      if (!schedule.notify) return [];
      return sessionsOn(schedule, dayKey(now)).map((session) => ({
        ...session,
        note,
      }));
    })
    .filter(
      (one) =>
        !one.cancelled &&
        one.start > minute &&
        one.start - minute <= NOTIFY_BEFORE &&
        !announced.has(sessionKey(one)),
    );
}

/** "Mon, Wed, Fri" */
export const daysText = (days: Weekday[]) =>
  [...days]
    .sort((a, b) => a - b)
    .map((day) => weekdayNames[day])
    .join(", ");
