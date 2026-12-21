import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { CaseSensitive, Pin, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { extensionsFor } from "../editor/extensions";
import { hasUnsaved, saveNow, saveSoon, useSaveStatus } from "../lib/autosave";
import { toChecklist, toPlain } from "../lib/convert";
import { isUntouched, snapshot, updateNote, type Note, type NoteVersion } from "../lib/db";
import { exportNote } from "../lib/exportNote";
import { same } from "../lib/same";
import { noteTypes } from "../lib/noteTypes";
import { FindBar } from "./FindBar";
import { FormatBar } from "./FormatBar";
import { HistorySheet } from "./HistorySheet";
import { IconButton } from "./IconButton";
import { MoreMenu } from "./MoreMenu";
import { TypeBar } from "./TypeBar";

const statusText = { saved: "Saved", saving: "Saving", error: "Not saved, will try again" };

type Props = {
  note: Note;
  /** The other version, when this note was changed on two devices at once. */
  rival?: Note;
  grow: boolean;
  onDelete: (note: Note) => void;
  onOpen: (id: string) => void;
};

/**
 * Give it a key with the note's id and type. While someone types, the editor is the newest copy;
 * changes from another device or the history are taken in between.
 */
export function NotePage({ note, rival, grow, onDelete, onOpen }: Props) {
  const [title, setTitle] = useState(note.title);
  const [showFormat, setShowFormat] = useState(false);
  /** How often Ctrl+F was pressed since the find bar opened. 0 is closed. */
  const [finding, setFinding] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [message, setMessage] = useState("");
  const status = useSaveStatus();
  const titleInput = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    extensions: extensionsFor(note.type, () => titleInput.current?.focus()),
    content: note.content,
    editorProps: { attributes: { "aria-label": "Note text" } },
    onUpdate: ({ editor }) => saveSoon(note.id, { content: editor.getJSON() }),
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setFinding((count) => count + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (hasUnsaved(note.id)) return;
    setTitle(note.title);
    if (!note.content || same(note.content, editor.getJSON())) return;
    const { from } = editor.state.selection;
    editor.commands.setContent(note.content, { emitUpdate: false });
    editor.commands.setTextSelection(Math.min(from, editor.state.doc.content.size));
  }, [editor, note.id, note.title, note.content]);

  /** Settles a note that was changed on two devices. */
  const settle = async (rival: Note, keepRival: boolean) => {
    const copy = note.conflictOf ? note : rival;
    await updateNote(copy.id, { conflictOf: null });
    if (!keepRival) await updateNote(rival.id, { deletedAt: Date.now() });
  };

  const exportAs = async (extension: "txt" | "md") => {
    try {
      const saved = await exportNote({ title, content: editor.getJSON() }, extension);
      if (saved) setMessage("Exported");
    } catch (error) {
      console.error(error);
      setMessage("Could not export");
    }
  };

  const restore = async (version: NoteVersion) => {
    await saveNow();
    await snapshot(note.id);
    setTitle(version.title);
    editor.commands.setContent(version.content, { emitUpdate: true });
    // Copies made by the first test build have no type.
    saveSoon(note.id, { title: version.title, type: version.type ?? note.type });
    setShowHistory(false);
    await saveNow();
  };

  const convert = async () => {
    await saveNow();
    await snapshot(note.id);
    const content = editor.getJSON();
    await updateNote(
      note.id,
      note.type === "todo"
        ? { type: "note", content: toPlain(content) }
        : { type: "todo", content: toChecklist(content) },
    );
  };

  /** From the title into the first empty line, past any template heading. */
  const startWriting = () => {
    let target: number | undefined;
    editor.state.doc.descendants((node, pos) => {
      if (target === undefined && node.type.name === "paragraph" && node.content.size === 0) {
        target = pos + 1;
      }
    });
    editor.commands.setTextSelection(target ?? 1);
    // Tiptap's own focus command waits a frame, and fast typing would land in the title.
    editor.view.focus();
  };

  return (
    <div className="relative h-full overflow-hidden">
      <motion.div
        layoutId={grow ? `note-${note.id}` : undefined}
        style={{ borderRadius: 0 }}
        className="absolute inset-0 bg-paper"
        transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
      />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        inert={showHistory}
        className="relative flex h-full flex-col"
      >
        <div className="shrink-0 px-4 pt-3">
          <div className="flex items-center gap-2 pb-3">
            <p role="status" className="mr-auto flex items-center gap-1.5 text-xs font-medium uppercase">
              {noteTypes[note.type].label}
              <span
                aria-hidden
                className={`size-2.5 rounded-full border-[1.5px] border-ink ${status === "saved" ? "bg-reviewer" : "bg-accent"}`}
              />
              {message || statusText[status]}
            </p>
            <IconButton
              icon={CaseSensitive}
              label={showFormat ? "Hide formatting" : "Show formatting"}
              pressed={showFormat}
              onClick={() => setShowFormat(!showFormat)}
            />
            <IconButton
              icon={Pin}
              label={note.pinned ? "Unpin" : "Pin"}
              pressed={note.pinned}
              onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
            />
            <IconButton icon={Trash2} label="Move to Trash" onClick={() => onDelete(note)} />
            <MoreMenu
              note={note}
              onConvert={() => void convert()}
              onHistory={() => void saveNow().then(() => setShowHistory(true))}
              onExport={(extension) => void exportAs(extension)}
            />
          </div>
          {rival && (
            <div className="mb-3 rounded-button border-2 border-ink bg-orange p-2.5 text-sm text-on-type">
              <p className="mb-2">This note was changed on two devices at the same time.</p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["See the other", () => onOpen(rival.id)],
                    ["Keep only this", () => void settle(rival, false)],
                    ["Keep both", () => void settle(rival, true)],
                  ] as const
                ).map(([label, action]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={action}
                    className="h-9 rounded-button border-2 border-on-type bg-blank px-2.5 font-medium"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {finding > 0 && <FindBar editor={editor} focusCount={finding} onClose={() => setFinding(0)} />}
          <TypeBar note={note} editor={editor} />
          <AnimatePresence initial={false}>
            {showFormat && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="overflow-hidden"
              >
                <FormatBar editor={editor} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-rule">
          <div className="ruled-paper flex min-h-full flex-col pt-8 pr-5 pb-8 pl-14">
            <input
              ref={titleInput}
              type="text"
              aria-label="Title"
              placeholder="Title"
              value={title}
              autoFocus={isUntouched(note)}
              onChange={(event) => {
                setTitle(event.target.value);
                saveSoon(note.id, { title: event.target.value });
              }}
              onKeyDown={(event) => {
                const next = event.key === "Enter" || (event.key === "Tab" && !event.shiftKey);
                if (next && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  startWriting();
                }
              }}
              className="h-8 w-full shrink-0 bg-transparent font-display text-2xl font-bold outline-none placeholder:text-ink placeholder:opacity-60"
            />
            <EditorContent editor={editor} data-type={note.type} className="note-body flex flex-1 flex-col" />
          </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {showHistory && (
          <HistorySheet
            noteId={note.id}
            onRestore={(version) => void restore(version)}
            onClose={() => setShowHistory(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
