import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { uncheckAll } from "../editor/checklist";
import { answersHidden, hideAnswers } from "../editor/reviewer";
import { copyText } from "../lib/clipboard";
import { examCountdown } from "../lib/dates";
import { updateNote, type Note } from "../lib/db";
import { countTasks, toText } from "../lib/noteText";

type Props = { note: Note; editor: Editor };

/** The row of tools that only one note type has. */
export function TypeBar({ note, editor }: Props) {
  switch (note.type) {
    case "todo":
    case "grocery":
      return <ChecklistBar note={note} editor={editor} />;
    case "prompt":
      return <PromptBar editor={editor} />;
    case "reviewer":
      return <ReviewerBar note={note} editor={editor} />;
    default:
      return null;
  }
}

const button =
  "h-9 shrink-0 rounded-button border-2 border-ink px-3 text-sm font-medium shadow-pressed transition-[translate,box-shadow] duration-100 active:translate-0.5 active:shadow-none disabled:opacity-50";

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
          content: [{ type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph" }] }],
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
        <div aria-hidden className="mt-1 h-2.5 max-w-48 overflow-hidden rounded-full border-[1.5px] border-ink">
          <div
            className="h-full origin-left bg-todo transition-transform duration-200"
            style={{ transform: `scaleX(${total ? done / total : 0})` }}
          />
        </div>
      </div>
      {note.type === "grocery" && (
        <button type="button" onClick={addSection} className={`${button} bg-surface`}>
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
  const isEmpty = useEditorState({ editor, selector: ({ editor }) => editor.state.doc.textContent === "" });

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
        {result === "failed" && "Could not copy. Select the text and press Ctrl+C."}
      </p>
    </div>
  );
}

function ReviewerBar({ note, editor }: Props) {
  const hidden = useEditorState({ editor, selector: ({ editor }) => answersHidden(editor) });

  return (
    <div className="flex flex-wrap items-center gap-2 pb-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        Exam
        <input
          type="date"
          value={note.examDate ?? ""}
          onChange={(event) => void updateNote(note.id, { examDate: event.target.value || null })}
          className="h-9 rounded-button border-2 border-ink bg-surface px-2 font-normal"
        />
      </label>
      {note.examDate && <span className="text-sm">{examCountdown(note.examDate)}</span>}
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
  );
}
