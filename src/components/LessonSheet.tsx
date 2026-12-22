import { useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { clockText, parseDue, timeText } from "../lib/dates";
import type { Note } from "../lib/db";
import { noteColors, type NoteColor } from "../lib/noteTypes";
import {
  clashes,
  shortName,
  weekdayNames,
  wordsFor,
  type Lesson,
  type Schedule,
  type Weekday,
} from "../lib/schedule";
import { Sheet } from "./Sheet";
import { bigButton, textField } from "./styles";

export const lessonColors: NoteColor[] = [
  "green",
  "blue",
  "coral",
  "lilac",
  "yellow",
  "pink",
];
const modes = ["Face to face", "Online"];

type Props = {
  schedule: Schedule;
  lesson: Lesson;
  isNew: boolean;
  /** Neotes that a class can be linked to. */
  notes: Note[];
  onSave: (lesson: Lesson) => void;
  onRemove: () => void;
  onClose: () => void;
};

const toMinutes = (clock: string) => parseDue(`2000-01-01T${clock}`).start ?? 0;

/** Adds or changes a class. */
export function LessonSheet({
  schedule,
  lesson: start,
  isNew,
  notes,
  onSave,
  onRemove,
  onClose,
}: Props) {
  const words = wordsFor(schedule);
  const [lesson, setLesson] = useState(start);
  const [customMode, setCustomMode] = useState(!modes.includes(start.mode));
  const [removing, setRemoving] = useState(false);
  const change = (changes: Partial<Lesson>) =>
    setLesson({ ...lesson, ...changes });

  const found = clashes(schedule, lesson);
  const backwards = lesson.end <= lesson.start;
  const ready = lesson.subject.trim() && lesson.days.length > 0 && !backwards;
  const linkable = notes.filter(
    (note) =>
      !note.deletedAt &&
      !note.template &&
      note.type !== "schedule" &&
      note.type !== "password",
  );

  const text = (
    label: string,
    key: "subject" | "room" | "teacher" | "short",
    hint?: string,
  ) => (
    <label className="min-w-0 font-medium">
      {label} {hint && <span className="font-normal">{hint}</span>}
      <input
        type="text"
        autoComplete="off"
        autoFocus={key === "subject" && isNew}
        value={lesson[key]}
        maxLength={key === "short" ? 6 : undefined}
        placeholder={
          key === "short"
            ? shortName({ short: "", subject: lesson.subject }) || "BIO"
            : undefined
        }
        onChange={(event) => change({ [key]: event.target.value })}
        className={`${textField} mt-1 w-full`}
      />
    </label>
  );

  const chip = (on: boolean) =>
    `h-9 min-w-11 rounded-full border-2 border-ink px-3 text-sm font-bold ${on ? "bg-ink text-surface" : "bg-surface"}`;

  return (
    <Sheet
      title={isNew ? `Add ${words.thing}` : `Edit ${words.thing}`}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready)
            onSave({
              ...lesson,
              subject: lesson.subject.trim(),
              mode: lesson.mode.trim(),
            });
        }}
      >
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          {text(words.subject, "subject")}
          {text("Short", "short", "")}
        </div>

        <fieldset>
          <legend className="mb-1.5 font-medium">
            Days <span className="font-normal">(repeats every week)</span>
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {weekdayNames.map((name, index) => {
              const day = index as Weekday;
              const on = lesson.days.includes(day);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    change({
                      days: on
                        ? lesson.days.filter((one) => one !== day)
                        : [...lesson.days, day].sort(),
                    })
                  }
                  className={chip(on)}
                >
                  {name}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <label className="font-medium">
            Start
            <input
              type="time"
              required
              value={clockText(lesson.start)}
              onChange={(event) => {
                if (!event.target.value) return;
                const next = toMinutes(event.target.value);
                // The class keeps its length when it moves.
                change({
                  start: next,
                  end: Math.min(
                    next + (lesson.end - lesson.start),
                    24 * 60 - 1,
                  ),
                });
              }}
              className={`${textField} mt-1 w-full`}
            />
          </label>
          <label className="font-medium">
            End
            <input
              type="time"
              required
              value={clockText(lesson.end)}
              onChange={(event) =>
                event.target.value &&
                change({ end: toMinutes(event.target.value) })
              }
              className={`${textField} mt-1 w-full`}
            />
          </label>
        </div>
        {backwards && (
          <p role="alert" className="-mt-1 text-sm font-bold">
            The end has to be after the start.
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          {text(words.room, "room")}
          {text(words.teacher, "teacher")}
        </div>

        <fieldset>
          <legend className="mb-1.5 font-medium">Note</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {modes.map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={!customMode && lesson.mode === mode}
                onClick={() => {
                  setCustomMode(false);
                  change({ mode });
                }}
                className={chip(!customMode && lesson.mode === mode)}
              >
                {mode}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={customMode}
              onClick={() => {
                setCustomMode(true);
                if (modes.includes(lesson.mode)) change({ mode: "" });
              }}
              className={chip(customMode)}
            >
              Custom…
            </button>
          </div>
          {customMode && (
            <input
              type="text"
              autoFocus
              autoComplete="off"
              aria-label="Your own note"
              placeholder="Like: online every other week"
              value={lesson.mode}
              onChange={(event) => change({ mode: event.target.value })}
              className={`${textField} mt-2 w-full`}
            />
          )}
        </fieldset>

        <fieldset>
          <legend className="mb-1.5 font-medium">Color</legend>
          <div className="flex gap-2">
            {lessonColors.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={lesson.color === color}
                onClick={() => change({ color })}
                className={`grid size-9 place-items-center rounded-full border-2 border-ink text-on-type ${noteColors[color]} ${
                  lesson.color === color
                    ? "outline-2 outline-offset-2 outline-ink"
                    : ""
                }`}
              >
                {lesson.color === color && (
                  <Check size={16} strokeWidth={3} aria-hidden />
                )}
              </button>
            ))}
          </div>
        </fieldset>

        {linkable.length > 0 && (
          <label className="font-medium">
            Linked neotes{" "}
            <span className="font-normal">
              (like a reviewer for this subject)
            </span>
            <select
              value=""
              onChange={(event) =>
                event.target.value &&
                change({
                  links: [...new Set([...lesson.links, event.target.value])],
                })
              }
              className={`${textField} mt-1 w-full`}
            >
              <option value="">Link a neote…</option>
              {linkable
                .filter((note) => !lesson.links.includes(note.id))
                .map((note) => (
                  <option key={note.id} value={note.id}>
                    {note.title || "Untitled"}
                  </option>
                ))}
            </select>
            {lesson.links.length > 0 && (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {lesson.links.map((id) => (
                  <li key={id}>
                    <button
                      type="button"
                      title="Unlink"
                      onClick={() =>
                        change({
                          links: lesson.links.filter((one) => one !== id),
                        })
                      }
                      className="h-8 rounded-full border-2 border-ink px-2.5 text-xs font-bold"
                    >
                      {notes.find((note) => note.id === id)?.title ||
                        "Untitled"}{" "}
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </label>
        )}

        {found.length > 0 && (
          <p
            role="status"
            className="flex gap-2 rounded-button border-2 border-accent bg-accent/15 p-2.5 text-sm"
          >
            <AlertTriangle
              size={18}
              strokeWidth={2.4}
              aria-hidden
              className="shrink-0 text-accent"
            />
            <span>
              Overlaps{" "}
              {found
                .slice(0, 2)
                .map(
                  ({ lesson: other, day }) =>
                    `${other.subject} on ${weekdayNames[day]}, ${timeText(other.start)} to ${timeText(other.end)}`,
                )
                .join(", and ")}
              {found.length > 2 && `, and ${found.length - 2} more`}. Save
              anyway or change the time.
            </span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={!ready}
            className={`${bigButton} bg-accent text-on-type`}
          >
            Save {words.thing}
          </button>
          {!isNew &&
            (removing ? (
              <>
                <span className="text-sm">Remove it from every week?</span>
                <button
                  type="button"
                  onClick={onRemove}
                  className={`${bigButton} bg-surface`}
                >
                  Remove
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setRemoving(true)}
                className={`${bigButton} bg-surface`}
              >
                Remove {words.thing}
              </button>
            ))}
          {!ready && !backwards && (
            <span className="text-sm">
              {lesson.subject.trim()
                ? "Pick at least one day."
                : `Write the ${words.subject.toLowerCase()} first.`}
            </span>
          )}
        </div>
      </form>
    </Sheet>
  );
}
