import { useState } from "react";
import { Pin, Plus, RotateCcw } from "lucide-react";
import { motion } from "motion/react";
import { updateNote, type Note } from "../lib/db";
import { examCountdown } from "../lib/dates";
import { countTasks, noteLines } from "../lib/noteText";
import { colorOf, noteTypes } from "../lib/noteTypes";
import { sorts, type Sort } from "../lib/search";

type Filter = { name: string; empty: string; shows: (note: Note) => boolean };

const filters: Filter[] = [
  { name: "All", empty: "No notes yet. Press + to write one.", shows: (n) => !n.deletedAt },
  {
    name: "To-do",
    empty: "No to-do lists yet.",
    shows: (n) => !n.deletedAt && (n.type === "todo" || n.type === "grocery"),
  },
  { name: "Words", empty: "No word lists yet.", shows: (n) => !n.deletedAt && n.type === "word" },
  { name: "Reviewer", empty: "No reviewers yet.", shows: (n) => !n.deletedAt && n.type === "reviewer" },
  { name: "Prompts", empty: "No prompts yet.", shows: (n) => !n.deletedAt && n.type === "prompt" },
  {
    name: "Pinned",
    empty: "Nothing pinned. Open a note and press the pin.",
    shows: (n) => !n.deletedAt && n.pinned,
  },
  { name: "Trash", empty: "The Trash is empty. Deleted notes stay here for 30 days.", shows: (n) => Boolean(n.deletedAt) },
];

const tagFilter = (tag: string): Filter => ({
  name: `#${tag}`,
  empty: `No notes with #${tag}.`,
  shows: (note) => !note.deletedAt && note.tags.includes(tag),
});

const SORT_KEY = "neotes-sort";

function savedSort(): Sort {
  const saved = localStorage.getItem(SORT_KEY);
  return saved && saved in sorts ? (saved as Sort) : "edited";
}

type Props = {
  notes: Note[];
  activeId: string | null;
  /** Tiles grow into the page only when the page takes their place. */
  grow: boolean;
  onOpen: (id: string) => void;
  onNew: () => void;
};

export function Home({ notes, activeId, grow, onOpen, onNew }: Props) {
  const [filter, setFilter] = useState(filters[0]);
  const [sort, setSort] = useState(savedSort);
  const shown = notes
    .filter(filter.shows)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || sorts[sort].compare(a, b));
  const tags = [...new Set(notes.flatMap((note) => (note.deletedAt ? [] : note.tags)))].sort();

  const chip = (option: Filter) => (
    <button
      key={option.name}
      type="button"
      aria-pressed={option.name === filter.name}
      onClick={() => setFilter(option)}
      className={`h-9 shrink-0 rounded-full border-2 border-ink px-3 text-sm font-medium ${
        option.name === filter.name ? "bg-ink text-surface" : "bg-surface"
      }`}
    >
      {option.name}
    </button>
  );

  return (
    <div className="relative flex h-full flex-col">
      <div role="group" aria-label="Show" className="flex shrink-0 flex-wrap gap-2 px-4 pt-4">
        {filters.map(chip)}
      </div>
      <div className="flex shrink-0 items-center gap-2 px-4 pt-2">
        <select
          aria-label="Sort notes"
          title="Sort notes"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as Sort);
            localStorage.setItem(SORT_KEY, event.target.value);
          }}
          className="h-9 shrink-0 rounded-button border-2 border-ink bg-surface px-2 text-sm font-medium"
        >
          {(Object.keys(sorts) as Sort[]).map((option) => (
            <option key={option} value={option}>
              {sorts[option].label}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Tags" className="flex min-w-0 gap-2 overflow-x-auto [scrollbar-width:none]">
          {tags.map((tag) => chip(tagFilter(tag)))}
        </div>
      </div>

      <motion.div layoutScroll className="min-h-0 flex-1 overflow-y-auto p-4 pb-24">
        {shown.length === 0 && <p>{filter.empty}</p>}
        {filter.name === "Trash" && shown.length > 0 && (
          <p className="mb-3 text-sm">Deleted notes stay here for 30 days.</p>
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
        aria-label="New note"
        title="New note"
        onClick={onNew}
        className="absolute right-5 bottom-5 grid size-14 place-items-center rounded-tile border-[2.5px] border-ink bg-accent text-on-type shadow-button transition-[translate,box-shadow] duration-100 active:translate-0.5 active:shadow-pressed"
      >
        <Plus size={28} strokeWidth={3} aria-hidden />
      </button>
    </div>
  );
}

type TileProps = { note: Note; active: boolean; grow: boolean; onOpen: (id: string) => void };

function Tile({ note, active, grow, onOpen }: TileProps) {
  const type = noteTypes[note.type];
  const lines = noteLines(note.content).slice(0, 3);
  const inTrash = Boolean(note.deletedAt);
  const tasks = note.type === "todo" || note.type === "grocery" ? countTasks(note.content) : null;

  return (
    <div className="relative h-full min-h-28 text-on-type">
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
