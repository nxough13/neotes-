import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Check, Plus } from "lucide-react";
import { db, isLive } from "../lib/db";
import { dayKey, timeText } from "../lib/dates";
import {
  byTime,
  editTask,
  findTasks,
  taskKey,
  type Task,
} from "../lib/planner";
import {
  classesOn,
  nextClass,
  shortName,
  type ClassTime,
} from "../lib/schedule";
import { useNow } from "../lib/useNow";
import { wordsIn, type Word } from "../lib/words";

/** The widget's own colors: it is always a light paper page, whatever the theme. */
const ink = "#111";
const paper = "#FFFBEA";
const rule = "#EADFB8";
const margin = "#FF9C85";
const faint = "#6A5F3A";

const tabs = [
  { id: "today", name: "Today", color: "#FFD43B" },
  { id: "words", name: "Words", color: "#9CC9FF" },
  { id: "classes", name: "Classes", color: "#FFB86B" },
] as const;
type Tab = (typeof tabs)[number]["id"];

const TAB_KEY = "neotes-widget-tab";
const ROWS = 5;
const ROW = 26;

const openNeotes = () => void invoke("widget_open").catch(console.error);

type Row =
  | { kind: "task"; at: number | null; task: Task }
  | { kind: "class"; at: number; one: ClassTime };

/** Today's to-dos and classes, the word of the day, or the classes: never anything from Passwords. */
export function DesktopWidget() {
  const now = useNow();
  const notes = useLiveQuery(() => db.notes.toArray(), []);
  const [tab, setTab] = useState<Tab>(
    () => (localStorage.getItem(TAB_KEY) as Tab | null) ?? "today",
  );
  useEffect(() => localStorage.setItem(TAB_KEY, tab), [tab]);

  // Passwords neotes never reach the widget, not even their titles.
  const live = (notes ?? []).filter(
    (note) => isLive(note) && note.type !== "password",
  );
  const today = dayKey(now);
  const color = tabs.find((one) => one.id === tab)!.color;

  return (
    <div
      className="h-full p-1.5 select-none"
      style={{ fontFamily: "'DM Sans Variable', system-ui, sans-serif" }}
    >
      <div style={{ filter: "drop-shadow(4px 4px 0 #000)" }}>
        <div className="flex items-center gap-1.5 px-1 pb-1.5 text-[#F4F1EA]">
          <button
            type="button"
            aria-label="Drag to move"
            title="Drag to move"
            onPointerDown={(event) => {
              event.preventDefault();
              void getCurrentWindow().startDragging();
            }}
            className="grid cursor-grab grid-cols-2 gap-[3px] rounded p-1"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <span
                key={index}
                className="size-[3px] rounded-full bg-[#F4F1EA]"
              />
            ))}
          </button>
          <span className="flex-1 font-display text-[17px] font-bold">
            neotes<span style={{ color: "#FF6B4A" }}>.</span>
          </span>
          <button
            type="button"
            aria-label="New neote"
            title="New neote"
            onClick={() => void invoke("widget_new").catch(console.error)}
            className="grid size-7 place-items-center rounded-[10px] border-2 border-[#F4F1EA] bg-[#FF6B4A]"
            style={{ boxShadow: "2px 2px 0 #000" }}
          >
            <Plus size={16} strokeWidth={3} color={ink} aria-hidden />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Show"
          className="flex items-end gap-1 px-3"
        >
          {tabs.map((one) => {
            const active = one.id === tab;
            return (
              <button
                key={one.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(one.id)}
                className="relative rounded-t-[9px] border-2 border-b-0 px-2.5 text-[12.5px] font-bold"
                style={{
                  borderColor: ink,
                  color: ink,
                  background: active ? one.color : "#EFE8D8",
                  paddingTop: active ? 5 : 3,
                  paddingBottom: active ? 5 : 3,
                  marginBottom: active ? -2 : 0,
                  zIndex: active ? 1 : 0,
                }}
              >
                {one.name}
              </button>
            );
          })}
        </div>

        {/* The page itself opens Neotes, like Ctrl+Alt+Q. */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Open Neotes"
          onClick={openNeotes}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") openNeotes();
          }}
          className="relative cursor-pointer overflow-hidden rounded-[0_14px_14px_14px] border-[2.5px] pr-3 pl-8"
          style={{
            borderColor: ink,
            color: ink,
            background: paper,
            backgroundImage: `repeating-linear-gradient(transparent 0 ${ROW - 1}px, ${rule} ${ROW - 1}px ${ROW}px)`,
            backgroundPosition: `0 ${34}px`,
            height: 34 + ROWS * ROW + 26,
          }}
        >
          <span
            aria-hidden
            className="absolute inset-y-0 left-[22px] w-[2px]"
            style={{ background: margin }}
          />
          {notes === undefined ? null : tab === "today" ? (
            <TodayPage notes={live} today={today} now={now} accent={color} />
          ) : tab === "words" ? (
            <WordPage notes={live} today={today} />
          ) : (
            <ClassesPage notes={live} today={today} now={now} />
          )}
          <p
            className="absolute bottom-1 left-8 text-[11px]"
            style={{ color: "#9C9374" }}
          >
            Click to open · drag the dots to move
          </p>
        </div>
      </div>
    </div>
  );
}

function Heading({ title, side }: { title: string; side?: string }) {
  return (
    <div className="flex h-[34px] items-center justify-between">
      <b className="truncate font-display text-[17px]">{title}</b>
      {side && (
        <span
          className="shrink-0 text-[11px] font-bold"
          style={{ color: faint }}
        >
          {side}
        </span>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p
      className="flex items-center text-[13px]"
      style={{ height: ROW, color: faint }}
    >
      {text}
    </p>
  );
}

const longDay = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  month: "short",
  day: "numeric",
});

function TodayPage({
  notes,
  today,
  now,
  accent,
}: {
  notes: Parameters<typeof findTasks>[0];
  today: string;
  now: Date;
  accent: string;
}) {
  const tasks = findTasks(notes)
    .filter((task) => task.day === today)
    .sort(byTime);
  const classes = classesOn(notes, today).filter((one) => !one.cancelled);
  const rows: Row[] = [
    ...tasks.map((task) => ({ kind: "task" as const, at: task.start, task })),
    ...classes.map((one) => ({ kind: "class" as const, at: one.start, one })),
  ].sort((a, b) => (a.at ?? 24 * 60) - (b.at ?? 24 * 60));
  const left =
    tasks.filter((task) => !task.checked).length +
    classes.filter((one) => one.end > now.getHours() * 60 + now.getMinutes())
      .length;
  const shown = rows.slice(0, rows.length > ROWS ? ROWS - 1 : ROWS);

  return (
    <>
      <Heading
        title={longDay.format(now)}
        side={rows.length ? `${left} LEFT` : undefined}
      />
      {rows.length === 0 && <Empty text="Nothing planned today." />}
      {shown.map((row) =>
        row.kind === "task" ? (
          <div
            key={taskKey(row.task)}
            className="flex items-center gap-2 text-[14px]"
            style={{ height: ROW }}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={row.task.checked}
              aria-label={row.task.text}
              onClick={(event) => {
                // Ticking stays on the widget; it does not open Neotes.
                event.stopPropagation();
                void editTask(row.task, { checked: !row.task.checked }).catch(
                  console.error,
                );
              }}
              className="grid size-[15px] shrink-0 place-items-center rounded-[4px] border-2"
              style={{
                borderColor: ink,
                background: row.task.checked ? accent : "transparent",
              }}
            >
              {row.task.checked && (
                <Check size={10} strokeWidth={4} color={ink} aria-hidden />
              )}
            </button>
            <span
              className={`min-w-0 flex-1 truncate ${row.task.checked ? "line-through" : ""}`}
              style={row.task.checked ? { color: "#9A9080" } : undefined}
            >
              {row.task.text}
            </span>
            {row.at !== null && (
              <span
                className="shrink-0 text-[11px] font-bold"
                style={{ color: faint }}
              >
                {timeText(row.at)}
              </span>
            )}
          </div>
        ) : (
          <div
            key={`${row.one.note.id}/${row.one.lesson.id}`}
            className="flex items-center gap-2 text-[14px]"
            style={{ height: ROW }}
          >
            <span aria-hidden className="size-[15px] shrink-0" />
            <span className="min-w-0 flex-1 truncate">
              {shortName(row.one.lesson)}
            </span>
            <span
              className="shrink-0 rounded-full border px-1.5 text-[10px] font-bold"
              style={{ background: margin, borderColor: ink }}
            >
              class
            </span>
            <span
              className="shrink-0 text-[11px] font-bold"
              style={{ color: faint }}
            >
              {timeText(row.at)}
            </span>
          </div>
        ),
      )}
      {rows.length > shown.length && (
        <Empty text={`+${rows.length - shown.length} more in Neotes`} />
      )}
    </>
  );
}

/** The same word all day, a different one tomorrow; words not learned yet come first. */
function wordOfTheDay(words: Word[], today: string): Word | null {
  const pool = words.filter((word) => !word.learned && word.meaning);
  const from = pool.length ? pool : words.filter((word) => word.meaning);
  if (from.length === 0) return null;
  let hash = 0;
  for (const char of today) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const sorted = [...from].sort((a, b) => a.addedAt - b.addedAt);
  return sorted[hash % sorted.length];
}

function WordPage({
  notes,
  today,
}: {
  notes: Parameters<typeof findTasks>[0];
  today: string;
}) {
  const words = notes
    .filter((note) => note.type === "word")
    .flatMap((note) => wordsIn(note.content));
  const word = wordOfTheDay(words, today);
  if (!word)
    return (
      <>
        <Heading title="Word of the day" />
        <Empty text="Save words in a Words neote." />
      </>
    );
  return (
    <>
      <Heading
        title={word.term}
        side={word.part ? word.part.toUpperCase() : undefined}
      />
      <p
        className="line-clamp-3 text-[14px]"
        style={{ lineHeight: `${ROW}px` }}
      >
        {word.meaning}
      </p>
      {word.example && (
        <p
          className="line-clamp-2 text-[13px] italic"
          style={{ lineHeight: `${ROW}px`, color: faint }}
        >
          “{word.example}”
        </p>
      )}
    </>
  );
}

function ClassesPage({
  notes,
  today,
  now,
}: {
  notes: Parameters<typeof findTasks>[0];
  today: string;
  now: Date;
}) {
  const classes = classesOn(notes, today);
  if (classes.length === 0) {
    const next = nextClass(notes, now);
    return (
      <>
        <Heading title="No classes today" />
        {next ? (
          <Empty
            text={`Next: ${new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(next.day + "T00:00"))} ${timeText(next.start)} · ${shortName(next.lesson)}`}
          />
        ) : (
          <Empty text="Add classes in a Schedule neote." />
        )}
      </>
    );
  }
  return (
    <>
      <Heading title="Classes today" side={`${classes.length}`} />
      {classes.slice(0, ROWS).map((one) => (
        <div
          key={`${one.note.id}/${one.lesson.id}`}
          className="flex items-center gap-2 text-[14px]"
          style={{ height: ROW }}
        >
          <span
            className={`min-w-0 flex-1 truncate ${one.cancelled ? "line-through" : ""}`}
            style={one.cancelled ? { color: "#9A9080" } : undefined}
          >
            {shortName(one.lesson)}
            {one.room && <span style={{ color: faint }}> · {one.room}</span>}
          </span>
          <span
            className="shrink-0 text-[11px] font-bold"
            style={{ color: faint }}
          >
            {one.cancelled
              ? "cancelled"
              : `${timeText(one.start)}–${timeText(one.end)}`}
          </span>
        </div>
      ))}
    </>
  );
}
