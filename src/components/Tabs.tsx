import { Lock, X } from "lucide-react";
import type { Note } from "../lib/db";
import { colorOf } from "../lib/noteTypes";

type Props = {
  tabs: Note[];
  activeId: string;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
};

/** Section tabs. The active one is taller and joins the page below it. */
export function Tabs({ tabs, activeId, onOpen, onClose }: Props) {
  return (
    <nav
      aria-label="Open neotes"
      className="flex shrink-0 items-end gap-1 overflow-x-auto border-b-2 border-ink px-3 pt-2 [scrollbar-width:none]"
    >
      {tabs.map((note) => {
        const active = note.id === activeId;
        const title = note.title || "Untitled";
        return (
          <div
            key={note.id}
            className={`flex max-w-40 min-w-20 items-center rounded-t-button border-2 border-b-0 border-ink text-on-type ${colorOf(note)} ${
              active ? "h-10" : "h-9 opacity-80"
            }`}
          >
            <button
              type="button"
              aria-current={active || undefined}
              title={title}
              onClick={() => onOpen(note.id)}
              className={`flex h-full min-w-0 flex-1 items-center gap-1 pl-2.5 text-left text-sm ${active ? "font-bold" : "font-medium"}`}
            >
              {note.type === "password" && <Lock size={12} strokeWidth={3} aria-hidden className="shrink-0" />}
              <span className="truncate">{title}</span>
            </button>
            <button
              type="button"
              aria-label={`Close ${title}`}
              title="Close tab"
              onClick={() => onClose(note.id)}
              className="grid h-full w-7 shrink-0 place-items-center"
            >
              <X size={14} strokeWidth={2.4} aria-hidden />
            </button>
          </div>
        );
      })}
    </nav>
  );
}
