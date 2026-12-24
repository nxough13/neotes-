import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import {
  addDays,
  addMonths,
  dayKey,
  dayText,
  monthOf,
  monthText,
  timeText,
  toDue,
  weekdayText,
  weekOf,
} from "../lib/dates";
import { colorOf, noteColors } from "../lib/noteTypes";
import { isLive, type Note } from "../lib/db";
import { addTask, byTime, editTask, taskKey, type Task } from "../lib/planner";
import { classesOn, type ClassTime } from "../lib/schedule";
import { DayHours } from "./DayHours";
import { PlanSheet } from "./PlanSheet";
import { TickBox } from "./TickBox";
import { useMiniGuide } from "../lib/guide";

const views = { day: "Day", week: "Week", month: "Month" };
type View = keyof typeof views;
const VIEW_KEY = "neotes-planner";

function savedView(): View {
  const saved = localStorage.getItem(VIEW_KEY);
  return saved && saved in views ? (saved as View) : "day";
}

type Props = {
  tasks: Task[];
  notes: Note[];
  now: Date;
  onOpenNote: (id: string) => void;
};

const CLASSES_KEY = "neotes-planner-classes";

/** To-dos from every neote, by day and time. */
export function Planner({ tasks, notes, now, onOpenNote }: Props) {
  useMiniGuide("planner");
  const today = dayKey(now);
  const [view, setView] = useState(savedView);
  const [day, setDay] = useState(today);
  const [sheet, setSheet] = useState<{ task: Task | null; due: string } | null>(
    null,
  );

  const [showClasses, setShowClasses] = useState(
    () => localStorage.getItem(CLASSES_KEY) !== "off",
  );
  const hasSchedules = notes.some(
    (note) => note.type === "schedule" && isLive(note),
  );
  const classes = (day: string) => (showClasses ? classesOn(notes, day) : []);
  const toggleClasses = () => {
    localStorage.setItem(CLASSES_KEY, showClasses ? "off" : "on");
    setShowClasses(!showClasses);
  };
  const classRow = (one: ClassTime) => (
    <ClassRow
      key={`${one.note.id}/${one.lesson.id}`}
      one={one}
      onOpen={() => onOpenNote(one.note.id)}
    />
  );
  /** Exams first (they have no time), then classes and to-dos by time. To-dos without a time go last. */
  const mixed = (day: string) => [
    ...exams(day).map(examRow),
    ...[
      ...classes(day).map((one) => ({ at: one.start, row: classRow(one) })),
      ...on(day).map((task) => ({
        at: task.start ?? Infinity,
        row: row(task),
      })),
    ]
      .sort((a, b) => a.at - b.at)
      .map((item) => item.row),
  ];
  const on = (day: string) =>
    tasks.filter((task) => task.day === day).sort(byTime);
  /** Reviewer neotes with their exam on that day. Exams have no time, so they go first. */
  const exams = (day: string) =>
    notes.filter(
      (note) =>
        note.type === "reviewer" && isLive(note) && note.examDate === day,
    );
  const examRow = (note: Note) => (
    <ExamRow
      key={`exam/${note.id}`}
      note={note}
      onOpen={() => onOpenNote(note.id)}
    />
  );
  const show = (view: View) => {
    setView(view);
    localStorage.setItem(VIEW_KEY, view);
  };
  const plan = (task: Task) =>
    setSheet({
      task,
      due: toDue(task.day ?? day, task.day ? task.start : null),
    });
  const check = (task: Task) =>
    void editTask(task, { checked: !task.checked }).catch(console.error);
  const row = (task: Task) => (
    <TaskRow
      key={taskKey(task)}
      task={task}
      onPlan={() => plan(task)}
      onCheck={() => check(task)}
    />
  );

  return (
    <div className="relative h-full overflow-hidden">
      <div inert={sheet !== null} className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2">
          <h2 className="mr-auto font-display text-lg font-bold">Planner</h2>
          {day !== today && (
            <button
              type="button"
              onClick={() => setDay(today)}
              className="h-9 rounded-button border-2 border-ink px-2.5 text-sm font-bold"
            >
              Today
            </button>
          )}
          <div
            role="group"
            aria-label="Show"
            className="flex overflow-hidden rounded-button border-2 border-ink"
          >
            {(Object.keys(views) as View[]).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === view}
                onClick={() => show(option)}
                className={`h-8 px-2.5 text-sm font-bold -outline-offset-3 ${option === view ? "bg-todo text-on-type" : ""}`}
              >
                {views[option]}
              </button>
            ))}
          </div>
        </div>

        {view === "month" ? (
          <Month
            day={day}
            today={today}
            on={on}
            exam={(one) => exams(one).length > 0}
            onPick={(next) => (next === day ? show("day") : setDay(next))}
            onMove={setDay}
          />
        ) : (
          <WeekStrip
            day={day}
            today={today}
            on={on}
            exam={(one) => exams(one).length > 0}
            onPick={setDay}
          />
        )}

        {hasSchedules && view !== "month" && (
          <div className="flex shrink-0 items-center gap-2 px-4 pb-1.5 text-xs">
            <span className="mr-auto">
              Classes show as dashed blocks behind to-dos
            </span>
            <label className="flex items-center gap-1.5 font-bold">
              Classes
              <input
                type="checkbox"
                role="switch"
                checked={showClasses}
                onChange={toggleClasses}
                className="toggle"
              />
            </label>
          </div>
        )}

        {view === "day" && exams(day).length > 0 && (
          <ul className="shrink-0 border-t-2 border-rule px-4 py-1">
            {exams(day).map(examRow)}
          </ul>
        )}
        {view === "day" && (
          <DayHours
            key={day}
            day={day}
            now={day === today ? now : null}
            tasks={on(day)}
            classes={classes(day)}
            unplanned={tasks.filter((task) => !task.day)}
            onPlan={plan}
            onCheck={check}
            onNew={(start) => setSheet({ task: null, due: toDue(day, start) })}
            onMove={(task, due) =>
              void editTask(task, { due }).catch(console.error)
            }
          />
        )}
        {view === "week" && (
          <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-rule px-4 pb-24">
            {weekOf(day).map((one) => (
              <WeekDay key={one} day={one} selected={one === day}>
                {mixed(one)}
              </WeekDay>
            ))}
          </div>
        )}
        {view === "month" && (
          <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-rule px-4 pt-2 pb-24">
            <h3 className="font-display text-sm font-bold">{dayText(day)}</h3>
            {on(day).length + classes(day).length + exams(day).length > 0 ? (
              <ul>{mixed(day)}</ul>
            ) : (
              <p className="text-sm">Nothing planned.</p>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        inert={sheet !== null}
        aria-label="New to-do"
        title={`New to-do on ${dayText(day)}`}
        onClick={() => setSheet({ task: null, due: day })}
        className="absolute right-5 bottom-5 grid size-12 place-items-center rounded-tile border-[2.5px] border-ink bg-accent text-on-type lift-high"
      >
        <Plus size={24} strokeWidth={3} aria-hidden />
      </button>

      <AnimatePresence>
        {sheet && (
          <PlanSheet
            text={sheet.task?.text ?? null}
            due={sheet.due}
            minutes={sheet.task?.minutes ?? null}
            remind={sheet.task?.remind}
            repeat={sheet.task?.repeat}
            onOpenNote={
              sheet.task ? () => onOpenNote(sheet.task!.note.id) : undefined
            }
            onClose={() => setSheet(null)}
            onSave={(due, minutes, text, extra) => {
              setSheet(null);
              const saving = sheet.task
                ? editTask(sheet.task, { due, minutes, ...extra })
                : addTask(text, due!, minutes, extra);
              saving.catch(console.error);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Up to three dots, for how much there is that day. */
function Dots({ count, selected }: { count: number; selected: boolean }) {
  return (
    <span aria-hidden className="flex h-1.5 gap-0.5">
      {Array.from({ length: Math.min(count, 3) }, (_, index) => (
        <span
          key={index}
          className={`size-1.5 rounded-full ${selected ? "bg-on-type" : "bg-accent"}`}
        />
      ))}
    </span>
  );
}

const arrow = "grid size-9 shrink-0 place-items-center rounded-button";
const toDos = (count: number) => `${count} to-do${count === 1 ? "" : "s"}`;

type StripProps = {
  day: string;
  today: string;
  on: (day: string) => Task[];
  /** Whether a Reviewer has its exam that day. */
  exam: (day: string) => boolean;
  onPick: (day: string) => void;
};

/** A small green flag under a day that has an exam. */
function ExamMark({
  day,
  exam,
}: {
  day: string;
  exam: (day: string) => boolean;
}) {
  return exam(day) ? (
    <span
      aria-hidden
      className="h-1 w-3 rounded-full border border-ink bg-reviewer"
    />
  ) : null;
}

/** "January 2027", or "Dec 2026 to Jan 2027" for a week that crosses two months. */
export function weekMonths(day: string) {
  const week = weekOf(day);
  const [first, last] = [week[0], week[6]];
  if (first.slice(0, 7) === last.slice(0, 7)) return monthText(first);
  const short = (one: string) =>
    new Date(`${one}T12:00`).toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
    });
  return `${short(first)} to ${short(last)}`;
}

function WeekStrip({ day, today, on, exam, onPick }: StripProps) {
  return (
    <>
      <p className="shrink-0 px-4 pb-0.5 text-sm font-bold" aria-live="polite">
        {weekMonths(day)}
      </p>
      <div className="flex shrink-0 items-center px-1 pb-2">
        <button
          type="button"
          aria-label="Week before"
          title="Week before"
          onClick={() => onPick(addDays(day, -7))}
          className="grid h-14 w-6 shrink-0 place-items-center rounded-button"
        >
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden />
        </button>
        {weekOf(day).map((one) => {
          const selected = one === day;
          const count = on(one).length;
          return (
            <button
              key={one}
              type="button"
              aria-pressed={selected}
              aria-label={`${dayText(one)}, ${toDos(count)}${exam(one) ? ", exam" : ""}`}
              onClick={() => onPick(one)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-button border-2 py-1 ${
                selected
                  ? "border-ink bg-todo text-on-type"
                  : "border-transparent"
              }`}
            >
              <span className="text-xs font-bold">{weekdayText(one)}</span>
              <span
                className={`font-display leading-tight font-bold ${one === today && !selected ? "text-accent underline decoration-2" : ""}`}
              >
                {Number(one.slice(8))}
              </span>
              <Dots count={count} selected={selected} />
              <ExamMark day={one} exam={exam} />
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Week after"
          title="Week after"
          onClick={() => onPick(addDays(day, 7))}
          className="grid h-14 w-6 shrink-0 place-items-center rounded-button"
        >
          <ChevronRight size={18} strokeWidth={2.4} aria-hidden />
        </button>
      </div>
    </>
  );
}

function Month({
  day,
  today,
  on,
  exam,
  onPick,
  onMove,
}: StripProps & { onMove: (day: string) => void }) {
  const days = monthOf(day);
  const cells = [
    ...days,
    ...Array<null>((7 - (days.length % 7)) % 7).fill(null),
  ];
  const total = days.reduce((sum, one) => sum + (one ? on(one).length : 0), 0);
  return (
    <div className="shrink-0 px-3 pb-2">
      <div className="flex items-center">
        <button
          type="button"
          aria-label="Month before"
          title="Month before"
          onClick={() => onMove(addMonths(day, -1))}
          className={arrow}
        >
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden />
        </button>
        <h3 className="font-bold">{monthText(day)}</h3>
        <button
          type="button"
          aria-label="Month after"
          title="Month after"
          onClick={() => onMove(addMonths(day, 1))}
          className={arrow}
        >
          <ChevronRight size={18} strokeWidth={2.4} aria-hidden />
        </button>
        <span className="ml-auto text-sm">{toDos(total)}</span>
      </div>
      <div className="grid grid-cols-7 pb-0.5 text-center">
        {weekOf(day).map((one) => (
          <span key={one} aria-hidden className="text-xs font-bold">
            {weekdayText(one)[0]}
          </span>
        ))}
      </div>
      {/* The gaps between the days show the color behind them, as lines. */}
      <div className="grid grid-cols-7 gap-0.5 overflow-hidden rounded-button border-2 border-rule bg-rule text-center">
        {cells.map((one, index) => {
          if (!one) return <span key={index} className="bg-surface" />;
          const selected = one === day;
          const count = on(one).length;
          return (
            <button
              key={one}
              type="button"
              aria-pressed={selected}
              aria-label={`${dayText(one)}, ${toDos(count)}${exam(one) ? ", exam" : ""}`}
              title={selected ? "Open this day" : undefined}
              onClick={() => onPick(one)}
              className={`flex h-10 flex-col items-center justify-center gap-0.5 text-sm leading-none font-bold -outline-offset-3 ${
                selected ? "bg-todo text-on-type" : "bg-surface"
              }`}
            >
              <span
                className={
                  one === today && !selected
                    ? "text-accent underline decoration-2"
                    : ""
                }
              >
                {Number(one.slice(8))}
              </span>
              <Dots count={count} selected={selected} />
              <ExamMark day={one} exam={exam} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekDay({
  day,
  selected,
  children,
}: {
  day: string;
  selected: boolean;
  children: React.ReactNode[];
}) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) section.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return (
    <section ref={section} className="border-b-2 border-rule py-2.5">
      <h3
        className={`font-display text-sm font-bold ${selected ? "w-fit rounded-chip bg-todo px-1.5 text-on-type" : ""}`}
      >
        {dayText(day)}
      </h3>
      {children.length > 0 ? (
        <ul>{children}</ul>
      ) : (
        <p className="text-sm opacity-75">Nothing planned</p>
      )}
    </section>
  );
}

function TaskRow({
  task,
  onPlan,
  onCheck,
}: {
  task: Task;
  onPlan: () => void;
  onCheck: () => void;
}) {
  return (
    <li className="flex items-center gap-2 border-t border-rule text-sm first:border-t-0">
      <span
        aria-hidden
        className={`h-6 w-2 shrink-0 rounded-[3px] ${colorOf(task.note)}`}
      />
      <button
        type="button"
        title="Change the time"
        onClick={onPlan}
        className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span className="w-16 shrink-0 text-xs font-bold">
          {task.start === null ? "Any time" : timeText(task.start)}
        </span>
        <span
          className={`truncate ${task.checked ? "line-through opacity-65" : ""}`}
        >
          {task.text}
        </span>
      </button>
      <TickBox
        on={task.checked}
        label={`${task.text} is done`}
        onClick={onCheck}
      />
    </li>
  );
}

function ClassRow({ one, onOpen }: { one: ClassTime; onOpen: () => void }) {
  return (
    <li className="flex items-center gap-2 border-t border-rule text-sm first:border-t-0">
      <span
        aria-hidden
        className={`class-block h-6 w-2 shrink-0 rounded-[3px] border border-dashed border-ink ${noteColors[one.lesson.color]}`}
      />
      <button
        type="button"
        title="Open the schedule"
        onClick={onOpen}
        className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left"
      >
        <span className="w-16 shrink-0 text-xs font-bold">
          {timeText(one.start)}
        </span>
        <span
          className={`truncate ${one.cancelled ? "line-through opacity-65" : ""}`}
        >
          {one.lesson.subject}
          <span className="opacity-75">
            {[one.room, one.cancelled ? "cancelled" : ""]
              .filter(Boolean)
              .map((part) => ` · ${part}`)}
          </span>
        </span>
      </button>
    </li>
  );
}

function ExamRow({ note, onOpen }: { note: Note; onOpen: () => void }) {
  return (
    <li className="py-1">
      <button
        type="button"
        title="Open the reviewer"
        onClick={onOpen}
        className="flex min-h-9 w-full items-center gap-2 rounded-button border-2 border-ink bg-reviewer px-2 text-left text-sm text-on-type"
      >
        <CalendarDays
          size={16}
          strokeWidth={2.4}
          aria-hidden
          className="shrink-0"
        />
        <span className="w-14 shrink-0 text-xs font-bold">All day</span>
        <span className="min-w-0 truncate">
          <b>Exam</b> · {note.title || "Untitled reviewer"}
        </span>
      </button>
    </li>
  );
}
