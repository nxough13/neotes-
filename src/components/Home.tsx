import { memo, useState } from "react";
import { Lock, Pin, Plus, RotateCcw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { brands } from "../lib/brands";
import { updateNote, type Note } from "../lib/db";
import { examCountdown } from "../lib/dates";
import { countTasks, noteLines, type Line } from "../lib/noteText";
import { colorOf, noteTypes } from "../lib/noteTypes";
import type { Task } from "../lib/planner";
import { sorts, type Sort } from "../lib/search";
import { findUnopened, useOpened, useReminder } from "../lib/unopened";
import { vaultAttrs } from "../lib/vault";
import { websitesIn } from "../lib/websites";
import { nextClass, scheduleIn, sessionsOn, shortName } from "../lib/schedule";
import { dayKey, timeText } from "../lib/dates";
import { BrandLogo } from "./BrandLogo";
import { FilterRow } from "./FilterRow";
import { TodayStrip } from "./TodayStrip";
import { UnopenedAlert } from "./UnopenedAlert";

type Filter = { name: string; empty: string; shows: (note: Note) => boolean };

const filters: Filter[] = [
  { name: "All", empty: "No neotes yet. Press + to write one.", shows: (n) => !n.deletedAt },
  {
    name: "To-do",
    empty: "No to-do lists yet.",
    shows: (n) => !n.deletedAt && (n.type === "todo" || n.type === "grocery"),
  },
  { name: "Words", empty: "No word lists yet.", shows: (n) => !n.deletedAt && n.type === "word" },
  { name: "Reviewer", empty: "No reviewers yet.", shows: (n) => !n.deletedAt && n.type === "reviewer" },
  { name: "Prompts", empty: "No prompts yet.", shows: (n) => !n.deletedAt && n.type === "prompt" },
  { name: "Passwords", empty: "No passwords yet.", shows: (n) => !n.deletedAt && n.type === "password" },
  { name: "Websites", empty: "No websites yet.", shows: (n) => !n.deletedAt && n.type === "website" },
  { name: "Schedules", empty: "No schedules yet.", shows: (n) => !n.deletedAt && n.type === "schedule" },
  {
    name: "Pinned",
    empty: "Nothing pinned. Open a neote and press the pin.",
    shows: (n) => !n.deletedAt && n.pinned,
  },
  { name: "Trash", empty: "The Trash is empty. Deleted neotes stay here for 30 days.", shows: (n) => Boolean(n.deletedAt) },
];

const tagFilter = (tag: string): Filter => ({
  name: `#${tag}`,
  empty: `No neotes with #${tag}.`,
  shows: (note) => !note.deletedAt && note.tags.includes(tag),
});

const SORT_KEY = "neotes-sort";

function savedSort(): Sort {
  const saved = localStorage.getItem(SORT_KEY);
  return saved && saved in sorts ? (saved as Sort) : "edited";
}

type Props = {
  notes: Note[];
  tasks: Task[];
  now: Date;
  activeId: string | null;
  /** Tiles grow into the page only when the page takes their place. */
  grow: boolean;
  onOpen: (id: string) => void;
  onOpenAll: (ids: string[]) => void;
  onNew: () => void;
  onPlanner: () => void;
};

/** Remembered, so opening a sheet does not draw and measure every tile again. */
export const Home = memo(function Home({ notes, tasks, now, activeId, grow, onOpen, onOpenAll, onNew, onPlanner }: Props) {
  const [filterName, setFilterName] = useState("All");
  const [sort, setSort] = useState(savedSort);
  const tags = [...new Set(notes.flatMap((note) => (note.deletedAt ? [] : note.tags)))].sort();
  const options = [...filters, ...tags.map(tagFilter)];
  const filter = options.find((option) => option.name === filterName) ?? filters[0];
  const shown = notes
    .filter(filter.shows)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || sorts[sort].compare(a, b));

  const reminder = useReminder();
  const opened = useOpened();
  const unopened =
    reminder?.on && opened && now.getTime() >= reminder.snoozedUntil
      ? findUnopened(notes, opened, reminder.days, now.getTime()).filter(({ note }) => note.id !== activeId)
      : [];

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <FilterRow options={options.map((option) => option.name)} value={filter.name} onPick={setFilterName} />
      <TodayStrip tasks={tasks} next={nextClass(notes, now)} now={now} onOpen={onPlanner} />

      <motion.div layoutScroll className="min-h-0 flex-1 overflow-y-auto px-4 pb-24">
        <select
          aria-label="Sort neotes"
          title="Sort neotes"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as Sort);
            localStorage.setItem(SORT_KEY, event.target.value);
          }}
          className="mb-1 -ml-1 block h-8 rounded-button bg-surface text-xs font-medium"
        >
          {(Object.keys(sorts) as Sort[]).map((option) => (
            <option key={option} value={option}>
              {sorts[option].label}
            </option>
          ))}
        </select>
        {shown.length === 0 && <p>{filter.empty}</p>}
        {filter.name === "Trash" && shown.length > 0 && (
          <p className="mb-3 text-sm">Deleted neotes stay here for 30 days.</p>
        )}
        <ul className="grid grid-cols-2 gap-3">
          {shown.map((note) => (
            <li key={note.id} className="min-w-0">
              <Tile note={note} active={note.id === activeId} grow={grow} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      </motion.div>

      <button
        type="button"
        aria-label="New neote"
        title="New neote (Ctrl+N)"
        onClick={onNew}
        className="absolute right-5 bottom-5 grid size-14 place-items-center rounded-tile border-[2.5px] border-ink bg-accent text-on-type lift-high"
      >
        <Plus size={28} strokeWidth={3} aria-hidden />
      </button>

      <AnimatePresence>
        {unopened.length > 0 && <UnopenedAlert unopened={unopened} onOpenAll={onOpenAll} />}
      </AnimatePresence>
    </div>
  );
});

type TileProps = { note: Note; active: boolean; grow: boolean; onOpen: (id: string) => void };

function Tile({ note, active, grow, onOpen }: TileProps) {
  const type = noteTypes[note.type];
  const lines = (note.type === "schedule" ? scheduleLines(note) : noteLines(note.content)).slice(0, 3);
  const inTrash = Boolean(note.deletedAt);
  const tasks = note.type === "todo" || note.type === "grocery" ? countTasks(note.content) : null;

  return (
    <div className={`relative h-full min-h-28 rounded-tile text-on-type ${inTrash ? "" : "tile"}`}>
      <motion.div
        layoutId={grow && !inTrash ? `note-${note.id}` : undefined}
        style={{ borderRadius: 14 }}
        className={`absolute inset-0 border-2 border-ink ${colorOf(note)} ${active ? "shadow-button" : ""}`}
      />
      <button
        type="button"
        disabled={inTrash}
        aria-current={active || undefined}
        onClick={() => onOpen(note.id)}
        className="relative flex size-full flex-col justify-start rounded-tile p-3 text-left"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium uppercase">
          {type.label}
          {tasks && tasks.total > 0 && (
            <span className="normal-case">
              {tasks.done} of {tasks.total}
            </span>
          )}
          {note.type === "schedule" && (
            <span className="normal-case">
              {scheduleIn(note.content).lessons.length === 1 ? "1 class" : `${scheduleIn(note.content).lessons.length} classes`}
            </span>
          )}
          {note.type === "website" && <span className="normal-case">{websitesIn(note.content).length} links</span>}
          {note.type === "password" && <Lock size={11} strokeWidth={3} aria-label="Needs your PIN" />}
          {note.type === "reviewer" && note.examDate && (
            <span className="truncate normal-case">Exam {examCountdown(note.examDate).toLowerCase()}</span>
          )}
          {note.pinned && <Pin size={12} strokeWidth={2.4} aria-label="Pinned" className="ml-auto shrink-0" />}
        </span>
        <span className="line-clamp-2 font-display leading-tight font-bold wrap-anywhere">
          {note.title || "Untitled"}
        </span>
        {!inTrash && (
          <span className="mt-1 block text-sm leading-snug">
            {note.type === "password" && <Logos note={note} />}
            {lines.map((line, index) => (
              <span key={index} className="flex items-center gap-1.5">
                {line.checked !== undefined && (
                  <span
                    className={`size-3 shrink-0 rounded-[3px] border-[1.5px] border-on-type ${line.checked ? "bg-on-type" : ""}`}
                  />
                )}
                <span className={`truncate ${line.checked ? "line-through" : ""}`}>{line.text}</span>
              </span>
            ))}
          </span>
        )}
      </button>
      {inTrash && (
        <button
          type="button"
          onClick={() => void updateNote(note.id, { deletedAt: null })}
          className="absolute bottom-3 left-3 flex h-9 items-center gap-1.5 rounded-button border-2 border-on-type bg-blank px-2.5 text-sm font-medium"
        >
          <RotateCcw size={14} strokeWidth={2.4} aria-hidden />
          Restore
        </button>
      )}
    </div>
  );
}

/** The logos of the accounts inside, as far as they fit. */
function Logos({ note }: { note: Note }) {
  const ids = vaultAttrs(note.content).brands.slice(0, 5);
  if (ids.length === 0) return null;
  return (
    <span className="mb-1 flex gap-1 [--color-ink:var(--color-on-type)]">
      {ids.map((id) => (
        <BrandLogo key={id} name={brands.find((brand) => brand.id === id)?.name ?? "?"} size={22} />
      ))}
    </span>
  );
}

/** Today's classes, or the classes when there are none today. */
function scheduleLines(note: Note): Line[] {
  const schedule = scheduleIn(note.content);
  const today = sessionsOn(schedule, dayKey(new Date())).filter((one) => !one.cancelled);
  if (today.length > 0) {
    return today.map((one) => ({ text: `${timeText(one.start).replace(/\s?[AP]M$/i, "")} ${shortName(one.lesson)} ${one.room}`.trim() }));
  }
  return schedule.lessons.map((lesson) => ({ text: lesson.subject }));
}
