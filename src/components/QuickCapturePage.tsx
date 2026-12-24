import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import { Check, FilePlus2, Plus, Search, Sparkles } from "lucide-react";
import type { JSONContent } from "@tiptap/react";
import { useAi } from "../lib/ai";
import { createNote, db, deleteForever, updateNote } from "../lib/db";
import { readableNotes } from "../lib/readable";
import { SortSheet, type Sorted } from "./SortSheet";

/** Where lines that fit no neote go, when the person wants them out of Quick capture. */
const UNSORTED_TITLE = "Unsorted";
import { AnimatePresence } from "motion/react";
import { extensionsFor } from "../editor/extensions";
import {
  CaptureLines,
  isAdded,
  markAdded,
  removeFromPage,
  type Line,
} from "../editor/captureLines";
import { hasUnsaved, saveNow, saveSoon } from "../lib/autosave";
import { capturable, ensureQuick, saveCapture } from "../lib/captureTo";
import { QUICK_ID, type Note } from "../lib/db";
import { noteTypes } from "../lib/noteTypes";
import { same } from "../lib/same";
import { Sheet } from "./Sheet";
import { useMiniGuide } from "../lib/guide";
import { desktop } from "../lib/platform";

const emptyPage = { type: "doc", content: [{ type: "paragraph" }] };

type Props = {
  /** Undefined until this device has its page. */
  note: Note | undefined;
  notes: Note[];
  onOpenNote: (id: string) => void;
};

/**
 * The built-in page that quick captures land in. Lines can be added to a neote from here, one at
 * a time or by selecting some text. It is never in the neotes list, and cannot be renamed,
 * archived or put in the Trash.
 */
export function QuickCapturePage({ note, notes, onOpenNote }: Props) {
  useMiniGuide("capture");
  const [jot, setJot] = useState("");
  /** What is being added to a neote: a line, or the selected text. */
  const [adding, setAdding] = useState<Line | null>(null);
  /** The last thing added, so it can be taken out of the page. */
  const [added, setAdded] = useState<{
    line: Line;
    title: string;
    id: string;
  } | null>(null);
  const [selected, setSelected] = useState<{
    line: Line;
    x: number;
    y: number;
  } | null>(null);
  const ai = useAi();
  /** The lines being sorted with AI, while the sheet is open. */
  const [sorting, setSorting] = useState<Line[] | null>(null);
  /** How to take back the last AI sort: the pages as they were, and the new Notes it made. */
  const [sortUndo, setSortUndo] = useState<{
    count: number;
    before: Map<string, JSONContent | null>;
    created: string[];
    quick: JSONContent;
  } | null>(null);
  const actions = useRef({
    add: (line: Line) => setAdding(line),
    remove: (_line: Line) => {},
  });

  useEffect(() => {
    void ensureQuick();
  }, []);

  const editor = useEditor({
    extensions: [
      ...extensionsFor("note"),
      CaptureLines.configure({
        onAdd: (line) => actions.current.add(line),
        onRemove: (line) => actions.current.remove(line),
      }),
    ],
    content: note?.content ?? null,
    editorProps: { attributes: { "aria-label": "Quick capture" } },
    onUpdate: ({ editor }) => saveSoon(QUICK_ID, { content: editor.getJSON() }),
    onSelectionUpdate: ({ editor }) => {
      const { from, to, empty } = editor.state.selection;
      const text = editor.state.doc.textBetween(from, to, "\n").trim();
      if (empty || !text) return setSelected(null);
      const end = editor.view.coordsAtPos(to);
      setSelected({ line: { from, to, text }, x: end.left, y: end.bottom });
    },
    onBlur: () => setTimeout(() => setSelected(null), 150),
  });
  actions.current.remove = (line) => removeFromPage(editor, line);

  // Captures made with the keys, or on another device, come in while the page is open.
  useEffect(() => {
    if (!note || hasUnsaved(QUICK_ID)) return;
    const content = note.content ?? emptyPage;
    if (same(content, editor.getJSON())) return;
    const { from } = editor.state.selection;
    editor.commands.setContent(content, { emitUpdate: false });
    editor.commands.setTextSelection(
      Math.min(from, editor.state.doc.content.size),
    );
  }, [editor, note]);

  const addJot = async () => {
    const text = jot.trim();
    if (!text) return;
    await saveNow();
    await saveCapture(text, "quick");
    setJot("");
  };

  const addTo = async (target: string) => {
    const line = adding!;
    setAdding(null);
    try {
      const title = await saveCapture(line.text, target);
      // A new Note is the newest neote; there is nothing to point at until it has a name.
      markAdded(
        editor,
        line,
        target === "new" ? "new" : target,
        target === "new" ? "a new Note" : title,
      );
      setAdded({
        line: { ...line, to: Math.min(line.to, editor.state.doc.content.size) },
        title,
        id: target,
      });
    } catch {
      setAdded(null);
    }
  };

  /** Lines with text that were not added anywhere yet. */
  const unsorted = () => {
    const lines: Line[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      const from = pos + 1;
      const to = from + node.content.size;
      const text = node.textContent.trim();
      if (text && !isAdded(editor.state.doc, from, to))
        lines.push({ from, to, text });
      return false;
    });
    return lines;
  };

  const useSort = async (rows: Sorted[]) => {
    setSorting(null);
    await saveNow();
    const before = new Map<string, JSONContent | null>();
    const created: string[] = [];
    const quick = editor.getJSON();
    /** The one Unsorted neote: the one there already, or made the first time it is needed. */
    let unsortedId: string | null = null;
    const unsortedNeote = async () => {
      if (unsortedId) return unsortedId;
      const there = (await readableNotes()).find(
        (one) =>
          capturable(one) &&
          !one.template &&
          one.title.trim() === UNSORTED_TITLE,
      );
      if (there) unsortedId = there.id;
      else {
        unsortedId = await createNote("note");
        await updateNote(unsortedId, { title: UNSORTED_TITLE });
        created.push(unsortedId);
      }
      return unsortedId;
    };
    for (const { line, target: picked } of rows) {
      try {
        const target = picked === "unsorted" ? await unsortedNeote() : picked;
        if (!before.has(target))
          before.set(target, (await db.notes.get(target))?.content ?? null);
        const title = await saveCapture(line.text, target);
        markAdded(editor, line, target, title);
      } catch {
        // A neote deleted meanwhile: the line stays as it was.
      }
    }
    setAdded(null);
    setSortUndo({ count: rows.length, before, created, quick });
  };

  const undoSort = async () => {
    const undo = sortUndo!;
    setSortUndo(null);
    for (const [id, content] of undo.before) await updateNote(id, { content });
    if (undo.created.length) await deleteForever(undo.created);
    editor.commands.setContent(undo.quick);
    saveSoon(QUICK_ID, { content: undo.quick });
  };

  const empty = !note?.content || !editor.getText().trim();

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex shrink-0 flex-col gap-2 border-b-2 border-ink px-4 py-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="shrink-0 font-display text-xl font-bold">
            Quick capture
          </h2>
          <span className="truncate text-xs opacity-70">
            {desktop
              ? "Ctrl+Alt+J jots here from anywhere"
              : "Jot things down, sort them later"}
          </span>
          {ai.on && !empty && (
            <button
              type="button"
              data-guide="sort"
              onClick={() => {
                const lines = unsorted();
                if (lines.length) setSorting(lines);
                else setSortUndo(null);
              }}
              className="ml-auto flex shrink-0 items-center gap-1.5 self-center rounded-button border-2 border-ink px-2.5 py-1 text-sm font-bold"
            >
              <Sparkles size={14} strokeWidth={2.6} aria-hidden />
              Sort with AI
            </button>
          )}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addJot();
          }}
        >
          <input
            value={jot}
            onChange={(event) => setJot(event.target.value)}
            placeholder="Jot something down"
            aria-label="Jot something down"
            className="h-10 min-w-0 flex-1 rounded-button border-2 border-ink bg-surface px-3"
          />
          <button
            type="submit"
            disabled={!jot.trim()}
            aria-label="Add to Quick capture"
            className="grid size-10 shrink-0 place-items-center rounded-button border-2 border-ink bg-todo text-on-type disabled:opacity-50"
          >
            <Plus size={18} strokeWidth={3} aria-hidden />
          </button>
        </form>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="ruled-paper flex min-h-full flex-col pt-4 pr-5 pb-8 pl-14">
          {empty && (
            <p className="pointer-events-none text-sm leading-8 opacity-70">
              Nothing here yet. What you jot down lands here, one point at a
              time. Tap a line to add it to a neote, or select some words.
            </p>
          )}
          <EditorContent
            editor={editor}
            data-type="note"
            data-guide="capture-lines"
            className="note-body flex flex-1 flex-col"
          />
        </div>
      </div>

      {sortUndo && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-t-2 border-ink px-4 py-1.5 text-sm"
        >
          <Check size={15} strokeWidth={3} aria-hidden className="shrink-0" />
          <span className="mr-auto truncate">
            Added {sortUndo.count} line{sortUndo.count === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            onClick={() => void undoSort()}
            className="shrink-0 rounded-button border-2 border-ink px-2 py-0.5 font-bold"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setSortUndo(null)}
            className="shrink-0 underline"
          >
            OK
          </button>
        </div>
      )}

      {added && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-t-2 border-ink px-4 py-1.5 text-sm"
        >
          <Check size={15} strokeWidth={3} aria-hidden className="shrink-0" />
          <span className="mr-auto truncate">Added to {added.title}</span>
          {added.id !== "new" && (
            <button
              type="button"
              onClick={() => onOpenNote(added.id)}
              className="shrink-0 underline"
            >
              Open
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              removeFromPage(editor, added.line);
              setAdded(null);
            }}
            className="shrink-0 rounded-button border-2 border-ink px-2 py-0.5 font-bold"
          >
            Remove from here
          </button>
        </div>
      )}

      {selected &&
        !adding &&
        createPortal(
          <button
            type="button"
            // Keeps the selection: a tap would otherwise move the focus out of the page first.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setAdding(selected.line);
              setSelected(null);
            }}
            className="fixed z-50 rounded-chip border-2 border-ink bg-todo px-2.5 py-1 text-xs font-bold text-on-type shadow-button"
            style={{
              left: Math.min(selected.x, window.innerWidth - 150),
              top: Math.min(selected.y + 8, window.innerHeight - 40),
            }}
          >
            Add to a neote
          </button>,
          document.body,
        )}

      <AnimatePresence>
        {sorting && (
          <SortSheet
            key="sort"
            lines={sorting}
            notes={notes}
            onUse={(rows) => void useSort(rows)}
            onClose={() => setSorting(null)}
          />
        )}
        {adding && (
          <PickNeote
            key="pick"
            text={adding.text}
            notes={notes}
            onPick={(target) => void addTo(target)}
            onClose={() => setAdding(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function PickNeote({
  text,
  notes,
  onPick,
  onClose,
}: {
  text: string;
  notes: Note[];
  onPick: (target: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const places = useMemo(() => {
    const words = query.trim().toLowerCase();
    return notes
      .filter(capturable)
      .filter(
        (note) =>
          !words || (note.title || "Untitled").toLowerCase().includes(words),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 40);
  }, [notes, query]);

  return (
    <Sheet title="Add to a neote" onClose={onClose}>
      <p className="mb-3 line-clamp-3 rounded-button border-2 border-ink/30 px-3 py-2 text-sm">
        {text}
      </p>
      <label className="mb-2 flex items-center gap-2 rounded-button border-2 border-ink px-3">
        <Search size={16} strokeWidth={2.4} aria-hidden />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a neote"
          aria-label="Find a neote"
          className="h-10 min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>
      <ul className="flex flex-col gap-1">
        <li>
          <button
            type="button"
            onClick={() => onPick("new")}
            className="flex w-full items-center gap-2 rounded-button px-3 py-2 text-left font-bold hover:bg-paper"
          >
            <FilePlus2 size={16} strokeWidth={2.4} aria-hidden />A new Note
          </button>
        </li>
        {places.map((note) => (
          <li key={note.id}>
            <button
              type="button"
              onClick={() => onPick(note.id)}
              className="flex w-full items-center gap-2 rounded-button px-3 py-2 text-left hover:bg-paper"
            >
              <span className="truncate">{note.title || "Untitled"}</span>
              <span className="ml-auto shrink-0 text-xs opacity-60">
                {noteTypes[note.type]?.label}
              </span>
            </button>
          </li>
        ))}
        {places.length === 0 && (
          <li className="px-3 py-2 text-sm opacity-70">
            No neote by that name.
          </li>
        )}
      </ul>
    </Sheet>
  );
}
