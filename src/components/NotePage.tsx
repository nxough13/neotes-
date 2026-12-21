import { useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { CaseSensitive, Pin, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { saveSoon, useSaveStatus } from "../lib/autosave";
import { updateNote, type Note } from "../lib/db";
import { noteTypes } from "../lib/noteTypes";
import { FormatBar } from "./FormatBar";
import { IconButton } from "./IconButton";

const extensions = [
  StarterKit.configure({ link: false }),
  Highlight,
  TaskList,
  TaskItem.configure({ nested: true }),
  Placeholder.configure({ placeholder: "Start writing" }),
];

const statusText = { saved: "Saved", saving: "Saving", error: "Not saved, will try again" };

type Props = { note: Note; grow: boolean; onDelete: (note: Note) => void };

/** Give it `key={note.id}`: the text is read once, then the editor is the newest copy. */
export function NotePage({ note, grow, onDelete }: Props) {
  const [title, setTitle] = useState(note.title);
  const [showFormat, setShowFormat] = useState(false);
  const status = useSaveStatus();
  const editor = useEditor({
    extensions,
    content: note.content,
    editorProps: { attributes: { "aria-label": "Note text" } },
    onUpdate: ({ editor }) => saveSoon(note.id, { content: editor.getJSON() }),
  });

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
              type="text"
              aria-label="Title"
              placeholder="Title"
              value={title}
              autoFocus={!note.title && !note.content}
              onChange={(event) => {
                setTitle(event.target.value);
                saveSoon(note.id, { title: event.target.value });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  editor.commands.focus("start");
                }
              }}
              className="h-8 w-full shrink-0 bg-transparent font-display text-2xl font-bold outline-none placeholder:text-ink placeholder:opacity-60"
            />
            <EditorContent editor={editor} className="note-body flex flex-1 flex-col" />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
