import { useEffect, useState, type ReactNode } from "react";
import { Pin, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { saveNow, useSaveStatus } from "../lib/autosave";
import {
  db,
  snapshot,
  updateNote,
  type Note,
  type NoteVersion,
} from "../lib/db";
import { exportNote } from "../lib/exportNote";
import { noteTypes } from "../lib/noteTypes";
import { HistorySheet } from "./HistorySheet";
import { IconButton } from "./IconButton";
import { MoreMenu } from "./MoreMenu";
import { saveAsTemplate, templatable } from "../lib/userTemplates";

const statusText = {
  saved: "Saved",
  saving: "Saving",
  error: "Not saved, will try again",
};

/** What every kind of page gets from the app. */
export type PageProps = {
  note: Note;
  /** The other version, when this note was changed on two devices at once. */
  rival?: Note;
  grow: boolean;
  onDelete: (note: Note) => void;
  onOpen: (id: string) => void;
};

type Props = PageProps & {
  /** The page behind the content. */
  background?: string;
  /** More buttons at the top. */
  buttons?: ReactNode;
  /** Rows of tools under the buttons. */
  tools?: ReactNode;
  /** A window over the page. The rest cannot be used while it is open. */
  sheet?: ReactNode;
  onConvert?: () => void;
  children: ReactNode;
};

/** The parts every open neote shares: saved status, pin, Trash, menu and history. */
export function PageFrame({
  note,
  rival,
  grow,
  onDelete,
  onOpen,
  background = "bg-paper",
  buttons,
  tools,
  sheet,
  onConvert,
  children,
}: Props) {
  const [showHistory, setShowHistory] = useState(false);
  const [message, setMessage] = useState("");
  const status = useSaveStatus();

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  /** Settles a note that was changed on two devices. */
  const settle = async (rival: Note, keepRival: boolean) => {
    const copy = note.conflictOf ? note : rival;
    await updateNote(copy.id, { conflictOf: null });
    if (!keepRival) await updateNote(rival.id, { deletedAt: Date.now() });
  };

  const exportAs = async (extension: "txt" | "md") => {
    try {
      await saveNow();
      const saved = await exportNote(
        (await db.notes.get(note.id)) ?? note,
        extension,
      );
      if (saved) setMessage("Exported");
    } catch (error) {
      console.error(error);
      setMessage("Could not export");
    }
  };

  const restore = async (version: NoteVersion) => {
    await saveNow();
    await snapshot(note.id);
    // Copies made by the first test build have no type.
    const { title, content, type = note.type } = version;
    await updateNote(note.id, { title, content, type });
    setShowHistory(false);
  };

  return (
    <div className="relative h-full overflow-hidden">
      <motion.div
        layoutId={grow ? `note-${note.id}` : undefined}
        style={{ borderRadius: 0 }}
        className={`absolute inset-0 ${background}`}
        transition={{ type: "spring", duration: 0.3, bounce: 0.1 }}
      />
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        inert={showHistory || Boolean(sheet)}
        className="relative flex h-full flex-col"
      >
        <div className="shrink-0 px-4 pt-3">
          <div className="flex items-center gap-2 pb-3">
            <p
              role="status"
              className="mr-auto flex min-w-0 items-center gap-1.5 text-xs font-medium uppercase"
            >
              {/* On a phone the buttons need the room; the tab's color shows the kind. */}
              <span className="hidden min-[440px]:inline">
                {noteTypes[note.type].label}
              </span>
              <span
                aria-hidden
                className={`size-2.5 shrink-0 rounded-full border-[1.5px] border-ink ${status === "saved" ? "bg-reviewer" : "bg-accent"}`}
              />
              <span className="truncate">{message || statusText[status]}</span>
            </p>
            {buttons}
            <IconButton
              icon={Pin}
              label={note.pinned ? "Unpin" : "Pin"}
              pressed={note.pinned}
              onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
            />
            <IconButton
              icon={Trash2}
              label="Move to Trash"
              onClick={() => onDelete(note)}
            />
            <MoreMenu
              note={note}
              onConvert={onConvert}
              onHistory={() => void saveNow().then(() => setShowHistory(true))}
              onSaveTemplate={
                templatable(note)
                  ? () =>
                      void saveNow()
                        .then(() => db.notes.get(note.id))
                        .then((latest) => saveAsTemplate(latest ?? note))
                        .then(() =>
                          setMessage("Saved as a template. Find it under +"),
                        )
                        .catch(() => setMessage("Could not save the template"))
                  : undefined
              }
              // A file would hold the passwords for anyone to read.
              onExport={
                note.type === "password"
                  ? undefined
                  : (extension) => void exportAs(extension)
              }
            />
          </div>
          {note.template && (
            <div className="mb-3 rounded-button border-2 border-ink bg-paper p-2.5 text-sm">
              Your template. New neotes made from it under + start like this,
              with to-dos unticked and no reminders. Changing it here does not
              change neotes already made from it.
            </div>
          )}
          {note.archivedAt && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-button border-2 border-ink bg-paper p-2.5 text-sm">
              <span className="mr-auto">
                Archived. It stays off the home screen, and its reminders,
                classes and exams rest.
              </span>
              <button
                type="button"
                onClick={() => void updateNote(note.id, { archivedAt: null })}
                className="rounded-button border-2 border-ink bg-surface px-2.5 py-1 font-bold"
              >
                Unarchive
              </button>
            </div>
          )}
          {rival && (
            <div className="mb-3 rounded-button border-2 border-ink bg-orange p-2.5 text-sm text-on-type">
              <p className="mb-2">
                This neote was changed on two devices at the same time.
              </p>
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
          {tools}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t-2 border-rule">
          {children}
        </div>
      </motion.div>

      <AnimatePresence>
        {showHistory && (
          <HistorySheet
            key="history"
            noteId={note.id}
            onRestore={(version) => void restore(version)}
            onClose={() => setShowHistory(false)}
          />
        )}
        {sheet}
      </AnimatePresence>
    </div>
  );
}
