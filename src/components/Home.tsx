import { memo, useMemo, useRef, useState } from "react";
import { Archive, Lock, Pin, Plus, RotateCcw, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { brands } from "../lib/brands";
import {
  deleteForever,
  emptyTrash,
  isLive,
  updateNote,
  type Note,
} from "../lib/db";
import { examCountdown } from "../lib/dates";
import { countTasks, noteLines, type Line } from "../lib/noteText";
import { colorOf, noteTypes } from "../lib/noteTypes";
import type { Task } from "../lib/planner";
import { sorts, type Sort } from "../lib/search";
import { findUnopened, useOpened, useReminder } from "../lib/unopened";
import { accountsText, vaultAttrs } from "../lib/vault";
import { duplicateNumbers } from "../lib/duplicates";
import { websitesIn } from "../lib/websites";
import { nextClass, scheduleIn, sessionsOn, shortName } from "../lib/schedule";
import { dayKey, timeText } from "../lib/dates";
import { BrandLogo } from "./BrandLogo";
import { FilterRow } from "./FilterRow";
import { TodayStrip } from "./TodayStrip";
import { UnopenedAlert } from "./UnopenedAlert";

type Filter = { name: string; empty: string; shows: (note: Note) => boolean };

const filters: Filter[] = [
  { name: "All", empty: "No neotes yet. Press + to write one.", shows: isLive },
  {
    name: "To-do",
    empty: "No to-do lists yet.",
    shows: (n) => isLive(n) && (n.type === "todo" || n.type === "grocery"),
  },
  {
    name: "Words",
    empty: "No word lists yet.",
    shows: (n) => isLive(n) && n.type === "word",
  },
  {
    name: "Reviewer",
    empty: "No reviewers yet.",
    shows: (n) => isLive(n) && n.type === "reviewer",
  },
  {
    name: "Prompts",
    empty: "No prompts yet.",
    shows: (n) => isLive(n) && n.type === "prompt",
  },
  {
    name: "Passwords",
    empty: "No passwords yet.",
    shows: (n) => isLive(n) && n.type === "password",
  },
  {
    name: "Websites",
    empty: "No websites yet.",
    shows: (n) => isLive(n) && n.type === "website",
  },
  {
    name: "Schedules",
    empty: "No schedules yet.",
    shows: (n) => isLive(n) && n.type === "schedule",
  },
  {
    name: "Pinned",
    empty: "Nothing pinned. Open a neote and press the pin.",
    shows: (n) => isLive(n) && n.pinned,
  },
  {
    name: "Archived",
    empty:
      "Nothing archived. Archive a neote from its ••• menu to put it away.",
    shows: (n) => !n.deletedAt && Boolean(n.archivedAt),
  },
  {
    name: "Trash",
    empty: "The Trash is empty. Deleted neotes stay here for 30 days.",
    shows: (n) => Boolean(n.deletedAt),
  },
];

const tagFilter = (tag: string): Filter => ({
  name: `#${tag}`,
  empty: `No neotes with #${tag}.`,
  shows: (note) => isLive(note) && note.tags.includes(tag),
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
  /** Moves a neote to the Trash, as dragging it onto the Trash button does. */
  onTrash: (note: Note) => void;
};

type Drag = { note: Note; x: number; y: number; over: boolean };

/** Remembered, so opening a sheet does not draw and measure every tile again. */
export const Home = memo(function Home({
  notes,
  tasks,
  now,
  activeId,
  grow,
  onOpen,
  onOpenAll,
  onNew,
  onPlanner,
  onTrash,
}: Props) {
  const [filterName, setFilterName] = useState("All");
  const [sort, setSort] = useState(savedSort);
  const tags = [
    ...new Set(notes.flatMap((note) => (isLive(note) ? note.tags : []))),
  ].sort();
  const options = [...filters, ...tags.map(tagFilter)];
  const filter =
    options.find((option) => option.name === filterName) ?? filters[0];
  const shown = notes
    .filter(filter.shows)
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) || sorts[sort].compare(a, b),
    );

  const numbers = useMemo(() => duplicateNumbers(notes), [notes]);
  const [emptying, setEmptying] = useState(false);

  const trashButton = useRef<HTMLButtonElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** A press that became a drag is not also a click that opens the neote. */
  const dragged = useRef(false);

  /** Mouse: drag after moving a little. Touch: hold still for a moment first, so scrolling still works. */
  const startPress = (note: Note, event: React.PointerEvent) => {
    if (event.button !== 0 || note.deletedAt) return;
    const touch = event.pointerType !== "mouse";
    const start = { x: event.clientX, y: event.clientY };
    let dragging = false;
    const overTrash = (x: number, y: number) => {
      const box = trashButton.current?.getBoundingClientRect();
      return (
        Boolean(box) &&
        x >= box!.left - 16 &&
        x <= box!.right + 16 &&
        y >= box!.top - 16 &&
        y <= box!.bottom + 16
      );
    };
    const begin = (x: number, y: number) => {
      dragging = true;
      dragged.current = true;
      navigator.vibrate?.(15);
      setDrag({ note, x, y, over: false });
    };
    const hold = touch
      ? setTimeout(() => begin(start.x, start.y), 450)
      : undefined;
    const move = (moved: PointerEvent) => {
      const far =
        Math.hypot(moved.clientX - start.x, moved.clientY - start.y) > 8;
      if (!dragging) {
        if (touch && far) stop();
        if (touch || !far) return;
        begin(moved.clientX, moved.clientY);
      }
      setDrag({
        note,
        x: moved.clientX,
        y: moved.clientY,
        over: overTrash(moved.clientX, moved.clientY),
      });
    };
    // While dragging, a finger moving must not scroll the list.
    const noScroll = (touchMove: TouchEvent) => {
      if (dragging) touchMove.preventDefault();
    };
    const up = (released: PointerEvent) => {
      if (dragging && overTrash(released.clientX, released.clientY))
        onTrash(note);
      stop();
    };
    const stop = () => {
      clearTimeout(hold);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("touchmove", noScroll);
      if (dragging) setDrag(null);
      setTimeout(() => (dragged.current = false), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("touchmove", noScroll, { passive: false });
  };

  const openUnlessDragged = (id: string) => {
    if (!dragged.current) onOpen(id);
  };

  const reminder = useReminder();
  const opened = useOpened();
  const unopened =
    reminder?.on && opened && now.getTime() >= reminder.snoozedUntil
      ? findUnopened(notes, opened, reminder.days, now.getTime()).filter(
          ({ note }) => note.id !== activeId,
        )
      : [];

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <FilterRow
        options={options.map((option) => option.name)}
        value={filter.name}
        onPick={setFilterName}
      />
      <TodayStrip
        tasks={tasks}
        next={nextClass(notes, now)}
        now={now}
        onOpen={onPlanner}
      />

      <motion.div
        layoutScroll
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-24"
      >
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
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <p className="mr-auto">Deleted neotes stay here for 30 days.</p>
            {emptying ? (
              <span
                role="alert"
                className="flex flex-wrap items-center gap-2 font-bold"
              >
                Delete all {shown.length} forever? This cannot be undone.
                <button
                  type="button"
                  onClick={() =>
                    void emptyTrash().then(() => setEmptying(false))
                  }
                  className="rounded-button border-2 border-ink bg-accent px-2.5 py-1 text-on-type"
                >
                  Delete forever
                </button>
                <button
                  type="button"
                  onClick={() => setEmptying(false)}
                  className="rounded-button border-2 border-ink px-2.5 py-1"
                >
                  Keep
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setEmptying(true)}
                className="rounded-button border-2 border-ink px-2.5 py-1 font-bold"
              >
                Empty Trash
              </button>
            )}
          </div>
        )}
        {filter.name === "Archived" && shown.length > 0 && (
          <p className="mb-3 text-sm">
            Archived neotes stay out of the way. Their reminders, classes and
            exams rest until you unarchive them.
          </p>
        )}
        <ul className="grid grid-cols-2 gap-3">
          {shown.map((note) => (
            <li key={note.id} className="min-w-0">
              <Tile
                note={note}
                number={numbers.get(note.id)}
                active={note.id === activeId}
                grow={grow}
                lifted={drag?.note.id === note.id}
                onOpen={openUnlessDragged}
                onPress={startPress}
              />
            </li>
          ))}
        </ul>
      </motion.div>

      <button
        ref={trashButton}
        type="button"
        aria-label="Trash"
        title="Trash. Drag a neote here to delete it"
        onClick={() => setFilterName("Trash")}
        className={`absolute right-23 bottom-5 grid size-14 place-items-center rounded-tile border-[2.5px] border-ink lift-high transition-transform ${
          drag?.over
            ? "scale-110 bg-accent text-on-type"
            : drag
              ? "bg-orange text-on-type"
              : "bg-surface"
        }`}
      >
        <Trash2 size={24} strokeWidth={2.6} aria-hidden />
      </button>

      {drag && (
        <div
          aria-hidden
          style={{ left: drag.x, top: drag.y }}
          className={`pointer-events-none fixed z-50 max-w-44 -translate-x-1/2 -translate-y-1/2 -rotate-3 truncate rounded-tile border-2 border-ink px-3 py-2 font-display text-sm font-bold text-on-type shadow-button ${colorOf(drag.note)}`}
        >
          {drag.note.title || "Untitled"}
        </div>
      )}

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
        {unopened.length > 0 && (
          <UnopenedAlert unopened={unopened} onOpenAll={onOpenAll} />
        )}
      </AnimatePresence>
    </div>
  );
});

type TileProps = {
  note: Note;
  /** Set when other neotes have the same title. */
  number?: number;
  active: boolean;
  grow: boolean;
  /** Being dragged to the Trash. */
  lifted: boolean;
  onOpen: (id: string) => void;
  onPress: (note: Note, event: React.PointerEvent) => void;
};

function Tile({
  note,
  number,
  active,
  grow,
  lifted,
  onOpen,
  onPress,
}: TileProps) {
  const [deleting, setDeleting] = useState(false);
  const type = noteTypes[note.type];
  const lines = (
    note.type === "schedule" ? scheduleLines(note) : noteLines(note.content)
  ).slice(0, 3);
  const inTrash = Boolean(note.deletedAt);
  const tasks =
    note.type === "todo" || note.type === "grocery"
      ? countTasks(note.content)
      : null;

  return (
    <div
      onPointerDown={(event) => onPress(note, event)}
      // A long press on a phone starts a drag, not the browser's own menu.
      onContextMenu={(event) =>
        (event.nativeEvent as PointerEvent).pointerType === "touch" &&
        event.preventDefault()
      }
      className={`relative h-full min-h-28 rounded-tile text-on-type select-none ${inTrash ? "" : "tile"} ${lifted ? "opacity-40" : ""}`}
    >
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
        // In the Trash the buttons sit at the bottom, below the title.
        className={`relative flex size-full flex-col justify-start rounded-tile p-3 text-left ${inTrash ? "pb-14" : ""}`}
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
              {scheduleIn(note.content).lessons.length === 1
                ? "1 class"
                : `${scheduleIn(note.content).lessons.length} classes`}
            </span>
          )}
          {note.type === "website" && (
            <span className="normal-case">
              {websitesIn(note.content).length} links
            </span>
          )}
          {note.type === "password" && (
            <Lock size={11} strokeWidth={3} aria-label="Needs your PIN" />
          )}
          {note.type === "reviewer" && note.examDate && (
            <span className="truncate normal-case">
              Exam {examCountdown(note.examDate).toLowerCase()}
            </span>
          )}
          {note.archivedAt && (
            <Archive
              size={12}
              strokeWidth={2.4}
              aria-label="Archived"
              className="shrink-0"
            />
          )}
          {note.pinned && (
            <Pin
              size={12}
              strokeWidth={2.4}
              aria-label="Pinned"
              className="ml-auto shrink-0"
            />
          )}
        </span>
        <span className="line-clamp-2 font-display leading-tight font-bold wrap-anywhere">
          {note.title || "Untitled"}
          {number && (
            <sup
              aria-label={`number ${number}`}
              className="ml-0.5 font-sans text-[0.7em] font-bold opacity-70"
            >
              {number}
            </sup>
          )}
        </span>
        {!inTrash && (
          <span className="mt-1 block text-sm leading-snug">
            {note.type === "password" && <Logos note={note} />}
            {note.type === "password" && (
              <span className="block">
                {accountsText(note.id, note.content)}
              </span>
            )}
            {lines.map((line, index) => (
              <span key={index} className="flex items-center gap-1.5">
                {line.checked !== undefined && (
                  <span
                    className={`size-3 shrink-0 rounded-[3px] border-[1.5px] border-on-type ${line.checked ? "bg-on-type" : ""}`}
                  />
                )}
                <span
                  className={`truncate ${line.checked ? "line-through" : ""}`}
                >
                  {line.text}
                </span>
              </span>
            ))}
          </span>
        )}
      </button>
      {inTrash && (
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5 text-sm font-medium">
          {deleting ? (
            <>
              <span className="w-full text-xs font-bold">
                Delete forever? This cannot be undone.
              </span>
              <button
                type="button"
                onClick={() => void deleteForever([note.id])}
                className="h-8 rounded-button border-2 border-on-type bg-accent px-2"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setDeleting(false)}
                className="h-8 rounded-button border-2 border-on-type bg-blank px-2"
              >
                Keep
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label="Restore"
                title="Restore"
                onClick={() => void updateNote(note.id, { deletedAt: null })}
                className="grid size-8 place-items-center rounded-button border-2 border-on-type bg-blank"
              >
                <RotateCcw size={14} strokeWidth={2.4} aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Delete forever"
                title="Delete forever"
                onClick={() => setDeleting(true)}
                className="grid size-8 place-items-center rounded-button border-2 border-on-type bg-blank"
              >
                <Trash2 size={14} strokeWidth={2.4} aria-hidden />
              </button>
            </>
          )}
        </div>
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
        <BrandLogo
          key={id}
          name={brands.find((brand) => brand.id === id)?.name ?? "?"}
          size={22}
        />
      ))}
    </span>
  );
}

/** Today's classes, or the classes when there are none today. */
function scheduleLines(note: Note): Line[] {
  const schedule = scheduleIn(note.content);
  const today = sessionsOn(schedule, dayKey(new Date())).filter(
    (one) => !one.cancelled,
  );
  if (today.length > 0) {
    return today.map((one) => ({
      text: `${timeText(one.start).replace(/\s?[AP]M$/i, "")} ${shortName(one.lesson)} ${one.room}`.trim(),
    }));
  }
  return schedule.lessons.map((lesson) => ({ text: lesson.subject }));
}
