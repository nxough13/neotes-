import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { uncheckAll } from "../editor/checklist";
import { answersHidden, hideAnswers } from "../editor/reviewer";
import { copyText } from "../lib/clipboard";
import { examCountdown } from "../lib/dates";
import { updateNote, type Note } from "../lib/db";
import { countTasks, toText } from "../lib/noteText";
import { CalendarDays } from "lucide-react";
import { dayText } from "../lib/dates";
import { canQuiz, cardsOf, isKnown, loadProgress } from "../lib/study";
import type { StudyMode } from "./Study";
import { HighlighterTools } from "./Highlighter";

type Props = {
  note: Note;
  editor: Editor;
  onStudy?: (mode: StudyMode) => void;
};

/** The row of tools that only one note type has. */
export function TypeBar({ note, editor, onStudy }: Props) {
  switch (note.type) {
    case "todo":
    case "grocery":
      return <ChecklistBar note={note} editor={editor} />;
    case "prompt":
      return <PromptBar editor={editor} />;
    case "reviewer":
      return <ReviewerBar note={note} editor={editor} onStudy={onStudy} />;
    default:
      return null;
  }
}

const button =
  "h-9 shrink-0 rounded-button border-2 border-ink px-3 text-sm font-medium lift disabled:opacity-50";

function ChecklistBar({ note, editor }: Props) {
  const { total, done } = useEditorState({
    editor,
    selector: ({ editor }) => countTasks(editor.getJSON()),
  });

  const addSection = () =>
    editor
      .chain()
      .insertContentAt(editor.state.doc.content.size, [
        { type: "heading", attrs: { level: 2 } },
        {
          type: "taskList",
          content: [
            {
              type: "taskItem",
              attrs: { checked: false },
              content: [{ type: "paragraph" }],
            },
          ],
        },
      ])
      .command(({ tr, commands }) => {
        // Into the new, empty heading.
        const list = tr.doc.lastChild!;
        return commands.focus(tr.doc.content.size - list.nodeSize - 1);
      })
      .run();

  return (
    <div className="flex items-center gap-2 pb-3">
      <div className="mr-auto min-w-0 flex-1">
        <p className="text-sm font-medium">
          {done} of {total} done
        </p>
        <div
          aria-hidden
          className="mt-1 h-2.5 max-w-48 overflow-hidden rounded-full border-[1.5px] border-ink"
        >
          <div
            className="h-full origin-left bg-todo transition-transform duration-200"
            style={{ transform: `scaleX(${total ? done / total : 0})` }}
          />
        </div>
      </div>
      {note.type === "grocery" && (
        <button
          type="button"
          onClick={addSection}
          className={`${button} bg-surface`}
        >
          Add section
        </button>
      )}
      <button
        type="button"
        disabled={done === 0}
        onClick={() => uncheckAll(editor)}
        className={`${button} bg-surface`}
      >
        Uncheck all
      </button>
    </div>
  );
}

function PromptBar({ editor }: { editor: Editor }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const isEmpty = useEditorState({
    editor,
    selector: ({ editor }) => editor.state.doc.textContent === "",
  });

  const copy = async () => {
    try {
      await copyText(toText(editor.getJSON()));
      setResult("copied");
    } catch (error) {
      console.error("Could not copy", error);
      setResult("failed");
    }
  };
  const latestCopy = useRef(copy);
  latestCopy.current = copy;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        void latestCopy.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);

  return (
    <div className="flex items-center gap-3 pb-3">
      <button
        type="button"
        disabled={isEmpty}
        title="Ctrl+Shift+C"
        onClick={() => void copy()}
        className={`${button} bg-prompt text-on-type`}
      >
        Copy prompt
      </button>
      <p role="status" className="text-sm">
        {result === "copied" && "Copied"}
        {result === "failed" &&
          "Could not copy. Select the text and press Ctrl+C."}
      </p>
    </div>
  );
}

function ReviewerBar({ note, editor, onStudy }: Props) {
  const hidden = useEditorState({
    editor,
    selector: ({ editor }) => answersHidden(editor),
  });
  const cards = useEditorState({
    editor,
    selector: ({ editor }) => cardsOf({ ...note, content: editor.getJSON() }),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  const progress = loadProgress(note.id);
  const toReview = cards.filter((card) => !isKnown(progress, card.term)).length;
  const countdown = note.examDate ? examCountdown(note.examDate) : null;

  return (
    <div className="flex flex-col gap-2 pb-3">
      {countdown && countdown !== "Done" && (
        <div className="flex items-center gap-2 rounded-button border-2 border-ink bg-reviewer px-2.5 py-2 text-[13px] text-on-type">
          <CalendarDays
            size={18}
            strokeWidth={2.4}
            aria-hidden
            className="shrink-0"
          />
          <span className="min-w-0 flex-1">
            <b>
              {countdown === "Today"
                ? "Exam today"
                : `Exam ${countdown.toLowerCase()}`}
            </b>{" "}
            · {dayText(note.examDate!)}
          </span>
          {cards.length > 0 && (
            <span className="shrink-0 text-[11px] font-bold">
              {toReview === 0 ? "All known" : `${toReview} to review`}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <HighlighterTools editor={editor} />
        {onStudy && (
          <>
            <button
              type="button"
              disabled={cards.length === 0}
              title={
                cards.length === 0
                  ? "Use the Highlighter to mark a word and its meaning first"
                  : `Flashcards for ${cards.length} words`
              }
              onClick={() => onStudy("flashcards")}
              className={`${button} bg-todo font-bold text-on-type`}
            >
              Flashcards
            </button>
            <button
              type="button"
              disabled={!canQuiz(cards)}
              title={
                canQuiz(cards)
                  ? "Four choices for each term"
                  : "A quiz needs at least two highlighted words with different meanings"
              }
              onClick={() => onStudy("quiz")}
              className={`${button} bg-prompt font-bold text-on-type`}
            >
              Quiz
            </button>
          </>
        )}
        <label className="flex items-center gap-2 text-sm font-medium">
          Exam
          <input
            type="date"
            value={note.examDate ?? ""}
            onChange={(event) =>
              void updateNote(note.id, { examDate: event.target.value || null })
            }
            className="h-9 rounded-button border-2 border-ink bg-surface px-2 font-normal"
          />
        </label>
        <button
          type="button"
          aria-pressed={hidden}
          title={hidden ? "Click a covered answer to peek at it" : undefined}
          onClick={() => hideAnswers(editor, !hidden)}
          className={`${button} ml-auto ${hidden ? "bg-todo text-on-type" : "bg-surface"}`}
        >
          {hidden ? "Show answers" : "Hide answers"}
        </button>
      </div>
    </div>
  );
}
