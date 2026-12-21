import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { versionsOf, type NoteVersion } from "../lib/db";
import { noteLines } from "../lib/noteText";
import { Sheet } from "./Sheet";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

type Props = { noteId: string; onRestore: (version: NoteVersion) => void; onClose: () => void };

export function HistorySheet({ noteId, onRestore, onClose }: Props) {
  const versions = useLiveQuery(() => versionsOf(noteId), [noteId]);
  const [chosen, setChosen] = useState<NoteVersion | null>(null);

  return (
    <Sheet
      title={chosen ? when.format(chosen.savedAt) : "Neote history"}
      onBack={chosen ? () => setChosen(null) : undefined}
      onClose={onClose}
    >
      {chosen ? (
        <>
          <div className="max-h-56 overflow-y-auto rounded-button border-2 border-ink bg-paper p-3">
            <p className="font-display font-bold">{chosen.title || "Untitled"}</p>
            {noteLines(chosen.content).map((line, index) => (
              <p key={index} className="wrap-anywhere">
                {line.checked !== undefined && (line.checked ? "[x] " : "[ ] ")}
                {line.text}
              </p>
            ))}
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => onRestore(chosen)}
            className="mt-3 h-10 w-full rounded-button border-2 border-ink bg-todo font-bold text-on-type"
          >
            Restore this copy
          </button>
          <p className="mt-2 text-sm">Your current text is kept in the history too.</p>
        </>
      ) : (
        <>
          {versions?.length === 0 && (
            <p>No older copies yet. Neotes keeps one about every 10 minutes while you edit, for 30 days.</p>
          )}
          <ul className="flex flex-col gap-2">
            {versions?.map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  onClick={() => setChosen(version)}
                  className="w-full rounded-button border-2 border-ink px-3 py-2 text-left"
                >
                  <span className="block font-medium">{when.format(version.savedAt)}</span>
                  <span className="block truncate text-sm">
                    {noteLines(version.content)[0]?.text ?? (version.title || "Empty")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
