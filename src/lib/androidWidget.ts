import { invoke } from "@tauri-apps/api/core";
import { liveQuery } from "dexie";
import { lessonColors, wordOfTheDay } from "../components/DesktopWidget";
import { addDays, dayKey, parseDay, timeText } from "./dates";
import { db, isLive, type Note } from "./db";
import { readableNotes } from "./readable";
import { byTime, editTask, findTasks, taskKey } from "./planner";
import { classesOn, nextClass, shortName } from "./schedule";
import { wordsIn } from "./words";

/**
 * The Android home screen widget is drawn by Android, not by this page. The app writes what it
 * shows into widget.json (src-tauri/src/mobile.rs), and reads back what was done on it, such as
 * ticked to-dos. The widget's code is in src-tauri/gen/android/.../NeotesWidget.kt.
 */

const ROWS = 6;
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const longDay = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "short",
  day: "numeric",
});
const monthDay = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

export type WidgetRow = {
  /** A to-do's key, to tick it; empty for a class. */
  key: string;
  text: string;
  side: string;
  checked: boolean;
  isClass: boolean;
};

export type WidgetSnapshot = {
  day: string;
  today: { title: string; left: number; rows: WidgetRow[]; more: number };
  word: { term: string; part: string; meaning: string; example: string } | null;
  week: {
    range: string;
    /** Hours shown, such as 8 to 18. */
    from: number;
    until: number;
    days: {
      letter: string;
      date: number;
      today: boolean;
      blocks: {
        name: string;
        start: number;
        end: number;
        color: string;
        cancelled: boolean;
      }[];
    }[];
    line: string;
  } | null;
  todo: { open: number; rows: WidgetRow[]; more: number };
};

/** What the widget shows: never anything from Passwords neotes, not even their titles. */
export function widgetSnapshot(all: Note[], now: Date): WidgetSnapshot {
  const notes = all.filter((note) => isLive(note) && note.type !== "password");
  const today = dayKey(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  const tasks = findTasks(notes);

  // Today: to-dos due today and today's classes, by time.
  const due = tasks.filter((task) => task.day === today).sort(byTime);
  const classesToday = classesOn(notes, today).filter((one) => !one.cancelled);
  const todayRows = [
    ...due.map((task) => ({
      at: task.start ?? 24 * 60,
      row: {
        key: taskKey(task),
        text: task.text,
        side: task.start === null ? "" : timeText(task.start),
        checked: task.checked,
        isClass: false,
      },
    })),
    ...classesToday.map((one) => ({
      at: one.start,
      row: {
        key: "",
        text: shortName(one.lesson),
        side: timeText(one.start),
        checked: false,
        isClass: true,
      },
    })),
  ]
    .sort((a, b) => a.at - b.at)
    .map((one) => one.row);
  const left =
    due.filter((task) => !task.checked).length +
    classesToday.filter((one) => one.end > minute).length;

  // Words: the word of the day.
  const words = notes
    .filter((note) => note.type === "word")
    .flatMap((note) => wordsIn(note.content));
  const word = wordOfTheDay(words, today);

  // Classes: this school week, Monday to Saturday, and Sunday when it has classes.
  const monday = addDays(today, -((parseDay(today).getDay() + 6) % 7));
  const all7 = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const byDay = new Map(all7.map((day) => [day, classesOn(notes, day)]));
  const days = all7.filter(
    (day, index) => index < 6 || byDay.get(day)!.length > 0,
  );
  const lessons = days.flatMap((day) => byDay.get(day)!);
  let week: WidgetSnapshot["week"] = null;
  if (lessons.length) {
    const next =
      byDay.get(today)?.find((one) => !one.cancelled && one.end > minute) ??
      nextClass(notes, now);
    const count = classesToday.length;
    week = {
      range: `${monthDay.format(parseDay(days[0]))}–${monthDay.format(parseDay(days[days.length - 1]))}`,
      from: Math.min(8, ...lessons.map((one) => Math.floor(one.start / 60))),
      until: Math.max(18, ...lessons.map((one) => Math.ceil(one.end / 60))),
      days: days.map((day) => ({
        letter: weekday.format(parseDay(day)).slice(0, 1),
        date: parseDay(day).getDate(),
        today: day === today,
        blocks: byDay.get(day)!.map((one) => ({
          name: shortName(one.lesson),
          start: one.start,
          end: one.end,
          color: lessonColors[one.lesson.color] ?? "#FFB86B",
          cancelled: one.cancelled,
        })),
      })),
      line: `${count === 0 ? "No classes today" : `${count} today`}${
        next
          ? ` · Next: ${next.day === today ? "" : `${weekday.format(parseDay(next.day))} `}${timeText(next.start)} · ${shortName(next.lesson)}`
          : ""
      }`,
    };
  }

  // To do: every open to-do, dated ones first.
  const open = tasks
    .filter((task) => !task.checked)
    .sort(
      (a, b) =>
        (a.day ?? "9999").localeCompare(b.day ?? "9999") ||
        (a.start ?? 24 * 60) - (b.start ?? 24 * 60),
    );

  const cut = (rows: WidgetRow[]) => {
    const shown = rows.slice(0, rows.length > ROWS ? ROWS - 1 : ROWS);
    return { rows: shown, more: rows.length - shown.length };
  };
  return {
    day: today,
    today: { title: longDay.format(now), left, ...cut(todayRows) },
    word: word && {
      term: word.term,
      part: word.part ? word.part.toUpperCase() : "",
      meaning: word.meaning,
      example: word.example ?? "",
    },
    week,
    todo: {
      open: open.length,
      ...cut(
        open.map((task) => ({
          key: taskKey(task),
          text: task.text,
          side: task.day
            ? monthDay.format(parseDay(task.day))
            : task.note.title || "Untitled",
          checked: false,
          isClass: false,
        })),
      ),
    },
  };
}

type Action =
  | { type: "tick"; key: string; text: string; checked: boolean }
  | { type: "new" };

/** Applies what was done on the widget. Returns true when it asked for a new neote. */
export async function takeWidgetActions(): Promise<boolean> {
  const actions = JSON.parse(
    await invoke<string>("widget_take_actions"),
  ) as Action[];
  let wantsNew = false;
  if (actions.length === 0) return false;
  const notes = await readableNotes();
  for (const action of actions) {
    if (action.type === "new") wantsNew = true;
    if (action.type !== "tick") continue;
    const tasks = findTasks(notes.filter((note) => isLive(note)));
    // The key is where the to-do was; the text makes sure it is still the same one.
    const noteId = action.key.split("/")[0];
    const task =
      tasks.find(
        (one) => taskKey(one) === action.key && one.text === action.text,
      ) ??
      tasks.find((one) => one.note.id === noteId && one.text === action.text);
    if (task && task.checked !== action.checked)
      await editTask(task, { checked: action.checked }).catch(console.error);
  }
  return wantsNew;
}

/** Keeps widget.json up to date while the app runs. Android app only. */
export function startAndroidWidget() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";
  const save = async () => {
    const json = JSON.stringify(
      widgetSnapshot(await readableNotes(), new Date()),
    );
    if (json === last) return;
    last = json;
    await invoke("widget_save", { json });
  };
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void save().catch(console.error), 800);
  };
  liveQuery(() => db.notes.toArray()).subscribe({
    next: soon,
    error: console.error,
  });
  // The day and "N LEFT" change with time too.
  setInterval(soon, 60_000);
  document.addEventListener("visibilitychange", soon);
}
