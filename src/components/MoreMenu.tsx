import { useEffect, useRef, useState } from "react";
import {
  AlignLeft,
  Archive,
  ArchiveRestore,
  Bell,
  Check,
  Ellipsis,
  FileText,
  History,
  LayoutTemplate,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
import { updateNote, type Note } from "../lib/db";
import { setMuted, useMuted } from "../lib/unopened";
import {
  colorOf,
  noteColors,
  noteTypes,
  type NoteColor,
} from "../lib/noteTypes";
import { IconButton } from "./IconButton";

type Props = {
  note: Note;
  onConvert?: () => void;
  onHistory: () => void;
  onExport?: (extension: "txt" | "md") => void;
  /** Only for kinds that can be templates. */
  onSaveTemplate?: () => void;
};

export function MoreMenu({
  note,
  onConvert,
  onHistory,
  onExport,
  onSaveTemplate,
}: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const muted = useMuted(note.id);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !root.current?.contains(event.target)
      )
        setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = (Icon: LucideIcon, label: string, action: () => void) => (
    <li>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          action();
        }}
        className="flex h-9 w-full items-center gap-2.5 rounded-chip px-2 text-left text-sm hover:bg-paper"
      >
        <Icon size={16} strokeWidth={2.4} aria-hidden />
        {label}
      </button>
    </li>
  );

  const current = colorOf(note);

  return (
    <div ref={root} className="relative">
      <IconButton
        icon={Ellipsis}
        label="More"
        pressed={open}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div className="absolute top-11 right-0 z-10 max-h-[calc(100vh-7rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-tile border-2 border-ink bg-surface p-2 shadow-button">
          <div
            role="group"
            aria-label="Color"
            className="grid grid-cols-4 gap-1.5 p-1 pb-2"
          >
            {(Object.keys(noteColors) as NoteColor[]).map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color}
                aria-pressed={noteColors[color] === current}
                title={color}
                onClick={() => {
                  // Picking the type's own color goes back to following the type.
                  const own = noteColors[color] === noteTypes[note.type].color;
                  void updateNote(note.id, { color: own ? null : color });
                }}
                className={`grid h-9 place-items-center rounded-chip border-2 border-ink text-on-type ${noteColors[color]}`}
              >
                {noteColors[color] === current && (
                  <Check size={16} strokeWidth={3} aria-hidden />
                )}
              </button>
            ))}
          </div>
          <ul className="border-t-2 border-rule pt-1">
            {note.type === "todo" &&
              onConvert &&
              item(AlignLeft, "Turn into plain note", onConvert)}
            {(note.type === "note" || note.type === "blank") &&
              onConvert &&
              item(ListChecks, "Turn into checklist", onConvert)}
            {item(History, "Neote history", onHistory)}
            {onSaveTemplate &&
              item(LayoutTemplate, "Save as template", onSaveTemplate)}
            {note.template
              ? null
              : note.archivedAt
                ? item(
                    ArchiveRestore,
                    "Unarchive",
                    () => void updateNote(note.id, { archivedAt: null }),
                  )
                : item(
                    Archive,
                    "Archive",
                    () => void updateNote(note.id, { archivedAt: Date.now() }),
                  )}
            {muted &&
              item(
                Bell,
                "Remind me when not opened",
                () => void setMuted([note.id], false),
              )}
            {onExport &&
              item(FileText, "Export as text (.txt)", () => onExport("txt"))}
            {onExport &&
              item(FileText, "Export as Markdown (.md)", () => onExport("md"))}
          </ul>
        </div>
      )}
    </div>
  );
}
