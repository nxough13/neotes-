import { useEffect, useMemo, useState } from "react";
import type { Line } from "../editor/captureLines";
import {
  AI_PER_DAY,
  AiProblem,
  allowGeminiToday,
  AskForGemini,
  resetTime,
  sortCaptures,
  AI_LONGEST,
} from "../lib/ai";
import { capturable } from "../lib/captureTo";
import type { Note } from "../lib/db";
import { noteTypes } from "../lib/noteTypes";
import { Sheet } from "./Sheet";

const button =
  "rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";

/**
 * Where a line goes: a neote's id, or "unsorted" for the one Unsorted neote. In the preview,
 * "none" marks a line no neote fits.
 */
export type Sorted = { line: Line; target: string };

type Stage =
  | { kind: "working" }
  | { kind: "pick"; rows: Sorted[]; toUnsorted: boolean }
  | { kind: "problem"; text: string }
  | { kind: "gemini" };

type Props = {
  lines: Line[];
  notes: Note[];
  onUse: (rows: Sorted[]) => void;
  onClose: () => void;
};

/**
 * Sort with AI: a suggested neote for each line not added yet. The AI gets the lines and the
 * neotes' titles only, never Passwords neotes. Nothing moves until the person says so.
 */
export function SortSheet({ lines, notes, onUse, onClose }: Props) {
  const places = useMemo(
    () =>
      notes
        .filter(capturable)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 60),
    [notes],
  );
  const [stage, setStage] = useState<Stage>({ kind: "working" });

  const ask = async () => {
    setStage({ kind: "working" });
    const sent = lines.slice(0, 100);
    const names = places.map(
      (note) =>
        `${(note.title || "Untitled").slice(0, 80)} (${noteTypes[note.type].label})`,
    );
    if (
      sent.map((l) => l.text).join("\n").length + names.join("\n").length >
      AI_LONGEST
    )
      return setStage({
        kind: "problem",
        text: "There are too many lines for one use. Add some by hand first, or select fewer.",
      });
    try {
      const picks = await sortCaptures(
        sent.map((line) => line.text),
        names,
      );
      setStage({
        kind: "pick",
        rows: sent.map((line, index) => {
          const pick = picks[index];
          return {
            line,
            target:
              pick === null || pick === undefined || pick === -1
                ? "none"
                : (places[pick]?.id ?? "none"),
          };
        }),
        toUnsorted: false,
      });
    } catch (error) {
      if (error instanceof AskForGemini) return setStage({ kind: "gemini" });
      setStage({
        kind: "problem",
        text:
          error instanceof AiProblem
            ? error.message
            : "Something went wrong. Try again later.",
      });
    }
  };

  useEffect(() => {
    void ask();
    // Asked once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fitting =
    stage.kind === "pick"
      ? stage.rows.filter((row) => row.target !== "none")
      : [];
  const unfit =
    stage.kind === "pick"
      ? stage.rows.filter((row) => row.target === "none")
      : [];
  const chosen =
    stage.kind === "pick"
      ? [
          ...fitting,
          ...(stage.toUnsorted
            ? unfit.map((row) => ({ ...row, target: "unsorted" }))
            : []),
        ]
      : [];

  return (
    <Sheet title="Sort with AI" onClose={onClose}>
      {stage.kind === "working" && (
        <p role="status" className="py-6 text-center font-bold">
          Finding a place for each line…
        </p>
      )}

      {stage.kind === "problem" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert">{stage.text}</p>
          <button
            type="button"
            onClick={onClose}
            className={`${button} bg-surface`}
          >
            Close
          </button>
        </div>
      )}

      {stage.kind === "gemini" && (
        <div className="flex flex-col gap-3">
          <p>
            The shared free AI is used up for today. Neotes can use Google's
            Gemini instead until it starts again at {resetTime()}.
          </p>
          <p className="text-sm">
            Google's free Gemini may keep your text to improve its products, and
            people at Google may read it. Don't use it for anything private. It
            still counts as one of your {AI_PER_DAY} a day.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => {
                allowGeminiToday();
                void ask();
              }}
              className={`${button} bg-todo text-on-type`}
            >
              Use Gemini today
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {stage.kind === "pick" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            A neote for each line. Change any you like. Nothing has moved yet.
          </p>
          <ul className="flex flex-col gap-2">
            {stage.rows.map((row, index) => (
              <li
                key={row.line.from}
                className="rounded-button border-2 border-ink bg-paper p-2.5"
              >
                <p className="mb-1.5 line-clamp-3 break-words">
                  {row.line.text}
                </p>
                {row.target === "none" && (
                  <p className="mb-1.5 text-sm italic">
                    No existing neote fits this.
                  </p>
                )}
                <select
                  value={row.target}
                  aria-label={`Where "${row.line.text.slice(0, 40)}" goes`}
                  onChange={(event) => {
                    const target = event.target.value;
                    setStage((now) =>
                      now.kind === "pick"
                        ? {
                            ...now,
                            rows: now.rows.map((one, i) =>
                              i === index ? { ...one, target } : one,
                            ),
                          }
                        : now,
                    );
                  }}
                  className="w-full rounded-chip border-2 border-ink bg-surface px-2 py-1.5 text-sm"
                >
                  {places.map((note) => (
                    <option key={note.id} value={note.id}>
                      {note.title || "Untitled"} ({noteTypes[note.type].label})
                    </option>
                  ))}
                  <option value="none">No neote fits</option>
                </select>
              </li>
            ))}
          </ul>
          {unfit.length > 0 && (
            <fieldset className="rounded-button border-2 border-ink p-2.5 text-sm">
              <legend className="px-1 font-bold">
                {unfit.length === 1
                  ? "1 line fits no neote"
                  : `${unfit.length} lines fit no neote`}
              </legend>
              {[
                [false, "Keep them unsorted here in Quick capture"],
                [true, "Put them together in one Unsorted neote"],
              ].map(([value, label]) => (
                <label
                  key={String(value)}
                  className="flex items-center gap-2 py-1"
                >
                  <input
                    type="radio"
                    name="unfit"
                    checked={stage.toUnsorted === value}
                    onChange={() =>
                      setStage((now) =>
                        now.kind === "pick"
                          ? { ...now, toUnsorted: value as boolean }
                          : now,
                      )
                    }
                    className="size-4 accent-[var(--color-todo)]"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          )}
          <p className="text-sm">
            Added lines stay here, marked as added, like when you add them one
            by one.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={chosen.length === 0}
              onClick={() => onUse(chosen)}
              className={`${button} bg-todo text-on-type`}
            >
              Add {chosen.length} line{chosen.length === 1 ? "" : "s"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
