import { useState } from "react";
import { clockText, dayText, parseDue, timeText } from "../lib/dates";
import type { Note } from "../lib/db";
import { wordsFor, type Change, type Schedule, type Session } from "../lib/schedule";
import { Sheet } from "./Sheet";
import { bigButton, textField } from "./styles";

type Props = {
  schedule: Schedule;
  session: Session;
  notes: Note[];
  /** Null puts that day back to the usual. */
  onChangeDay: (change: Omit<Change, "lessonId" | "day"> | null) => void;
  onEdit: () => void;
  onOpenNote: (id: string) => void;
  onClose: () => void;
};

const toMinutes = (clock: string) => parseDue(`2000-01-01T${clock}`).start ?? 0;

/** One class on one day: cancel or move it for that day only. */
export function SessionSheet({ schedule, session, notes, onChangeDay, onEdit, onOpenNote, onClose }: Props) {
  const words = wordsFor(schedule);
  const { lesson } = session;
  const [moving, setMoving] = useState(false);
  const [start, setStart] = useState(clockText(session.start));
  const [end, setEnd] = useState(clockText(session.end));
  const [room, setRoom] = useState(session.room);
  const links = lesson.links.flatMap((id) => notes.find((note) => note.id === id && !note.deletedAt) ?? []);
  const backwards = toMinutes(end) <= toMinutes(start);

  return (
    <Sheet title={lesson.subject} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p>
          <b>{dayText(session.day)}</b>, {timeText(session.start)} to {timeText(session.end)}
          {[session.room, lesson.teacher, lesson.mode].filter(Boolean).map((part) => ` · ${part}`)}
        </p>
        {session.cancelled && <p className="font-bold">Cancelled for this day.</p>}
        {session.change && !session.cancelled && <p className="font-bold">Changed for this day only.</p>}

        {moving ? (
          <form
            className="flex flex-col gap-3 rounded-button border-2 border-ink p-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (backwards) return;
              onChangeDay({ cancelled: false, start: toMinutes(start), end: toMinutes(end), room: room.trim() });
            }}
          >
            <p className="text-sm font-medium">Only {dayText(session.day)} changes. Other weeks stay the same.</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="font-medium">
                Start
                <input type="time" required value={start} onChange={(event) => setStart(event.target.value)} className={`${textField} mt-1 w-full`} />
              </label>
              <label className="font-medium">
                End
                <input type="time" required value={end} onChange={(event) => setEnd(event.target.value)} className={`${textField} mt-1 w-full`} />
              </label>
            </div>
            <label className="font-medium">
              {words.room}
              <input type="text" autoComplete="off" value={room} onChange={(event) => setRoom(event.target.value)} className={`${textField} mt-1 w-full`} />
            </label>
            {backwards && <p className="text-sm font-bold">The end has to be after the start.</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={backwards} className={`${bigButton} bg-todo text-on-type`}>
                Save for this day
              </button>
              <button type="button" onClick={() => setMoving(false)} className={`${bigButton} bg-surface`}>
                Back
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {session.change && (
              <button type="button" onClick={() => onChangeDay(null)} className={`${bigButton} bg-todo text-on-type`}>
                {session.cancelled ? "Undo cancel" : "Back to the usual"}
              </button>
            )}
            {!session.cancelled && (
              <button type="button" onClick={() => onChangeDay({ cancelled: true })} className={`${bigButton} bg-surface`}>
                Cancel this day
              </button>
            )}
            {!session.cancelled && (
              <button type="button" onClick={() => setMoving(true)} className={`${bigButton} bg-surface`}>
                Move this day
              </button>
            )}
            <button type="button" onClick={onEdit} className={`${bigButton} bg-surface`}>
              Edit every week
            </button>
          </div>
        )}

        {links.length > 0 && (
          <div>
            <h3 className="mb-1.5 font-medium">Linked neotes</h3>
            <div className="flex flex-wrap gap-2">
              {links.map((note) => (
                <button key={note.id} type="button" onClick={() => onOpenNote(note.id)} className={`${bigButton} bg-surface`}>
                  {note.title || "Untitled"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
