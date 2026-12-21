import { useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { AlignLeft, CaseSensitive, ListChecks, Pin, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { extensionsFor } from "../editor/extensions";
import { saveNow, saveSoon, useSaveStatus } from "../lib/autosave";
import { toChecklist, toPlain } from "../lib/convert";
import { isUntouched, updateNote, type Note } from "../lib/db";
import { noteTypes } from "../lib/noteTypes";
import { FormatBar } from "./FormatBar";
import { IconButton } from "./IconButton";
import { TypeBar } from "./TypeBar";

const statusText = { saved: "Saved", saving: "Saving", error: "Not saved, will try again" };

type Props = { note: Note; grow: boolean; onDelete: (note: Note) => void };

/**
 * Give it a key with the note's id and type: the text is read once, then the editor is the
 * newest copy.
 */
export function NotePage({ note, grow, onDelete }: Props) {
  const [title, setTitle] = useState(note.title);
  const [showFormat, setShowFormat] = useState(false);
  const status = useSaveStatus();
  const titleInput = useRef<HTMLInputElement>(null);
  const editor = useEditor({
    extensions: extensionsFor(note.type, () => titleInput.current?.focus()),
    content: note.content,
    editorProps: { attributes: { "aria-label": "Note text" } },
    onUpdate: ({ editor }) => saveSoon(note.id, { content: editor.getJSON() }),
  });

  const convert = async () => {
    await saveNow();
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
    <div className="relative h-full">
      <motion.div
        layoutId={grow ? `note-${note.id}` : undefined}
        style={{ borderRadius: 0 }}
        className="absolute inset-0 bg-paper"
        transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
      />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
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
              {statusText[status]}
            </p>
            {(note.type === "note" || note.type === "blank" || note.type === "todo") && (
              <IconButton
                icon={note.type === "todo" ? AlignLeft : ListChecks}
                label={note.type === "todo" ? "Turn into plain note" : "Turn into checklist"}
                onClick={() => void convert()}
              />
            )}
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
          </div>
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
    </div>
  );
}
