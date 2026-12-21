import { useState } from "react";
import type { Note } from "../lib/db";
import { colorOf, noteTypes } from "../lib/noteTypes";
import { searchNotes } from "../lib/search";
import { Sheet } from "./Sheet";

type Props = { notes: Note[]; onOpen: (id: string) => void; onClose: () => void };

export function SearchSheet({ notes, onOpen, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const results = searchNotes(notes, query).slice(0, 30);

  return (
    <Sheet title="Search all neotes" onClose={onClose}>
      <input
        type="text"
        autoFocus
        aria-label="Search all neotes"
        placeholder="Words or #tag"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && results[selected]) onOpen(results[selected].note.id);
          const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
          if (step && results.length > 0) {
            event.preventDefault();
            setSelected((selected + step + results.length) % results.length);
          }
        }}
        className="h-11 w-full rounded-button border-2 border-ink bg-paper px-3 outline-none"
      />
      <ul className="mt-3 flex min-h-56 flex-col gap-2">
        {results.map(({ note, line }, index) => (
          <li key={note.id}>
            <button
              type="button"
              ref={index === selected ? (row) => row?.scrollIntoView({ block: "nearest" }) : undefined}
              aria-current={index === selected || undefined}
              onClick={() => onOpen(note.id)}
              className={`w-full rounded-button border-2 border-ink px-3 py-2 text-left text-on-type ${colorOf(note)} ${
                index === selected ? "shadow-pressed" : "opacity-80"
              }`}
            >
              <span className="flex items-baseline gap-2">
                <span className="truncate font-display font-bold">{note.title || "Untitled"}</span>
                <span className="ml-auto shrink-0 text-xs">{noteTypes[note.type].label}</span>
              </span>
              {line && <span className="block truncate text-sm">{line}</span>}
            </button>
          </li>
        ))}
        {query.trim() && results.length === 0 && <li>No neotes match.</li>}
      </ul>
    </Sheet>
  );
}
