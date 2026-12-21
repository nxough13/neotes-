import { useState } from "react";
import { clockText, dayKey, parseDue, toDue } from "../lib/dates";
import { DEFAULT_MINUTES } from "../lib/planner";
import { bigButton, textField } from "./styles";
import { Sheet } from "./Sheet";

const lengths: [minutes: number, label: string][] = [
  [15, "15 minutes"],
  [30, "30 minutes"],
  [45, "45 minutes"],
  [60, "1 hour"],
  [90, "1 and a half hours"],
  [120, "2 hours"],
  [180, "3 hours"],
  [240, "4 hours"],
];

type Props = {
  /** The to-do, or null to write a new one. */
  text: string | null;
  due: string | null;
  minutes: number | null;
  onSave: (due: string | null, minutes: number, text: string) => void;
  onOpenNote?: () => void;
  onClose: () => void;
};

/** Picks when a to-do happens. */
export function PlanSheet({ text, due, minutes, onSave, onOpenNote, onClose }: Props) {
  const planned = due ? parseDue(due) : { day: dayKey(new Date()), start: null };
  const [name, setName] = useState(text ?? "");
  const [day, setDay] = useState(planned.day);
  const [time, setTime] = useState(planned.start === null ? "" : clockText(planned.start));
  const [length, setLength] = useState(minutes ?? DEFAULT_MINUTES);

  return (
    <Sheet title={text === null ? "New to-do" : "Plan a time"} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const start = time ? parseDue(`${day}T${time}`).start : null;
          onSave(toDue(day, start), length, name.trim());
        }}
      >
        {text === null ? (
          <label className="font-medium">
            What needs doing?
            <input
              type="text"
              autoFocus
              required
              pattern=".*\S.*"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={`${textField} mt-1 w-full`}
            />
          </label>
        ) : (
          <p className="line-clamp-2 font-display font-bold wrap-anywhere">{text}</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="font-medium">
            Day
            <input
              type="date"
              required
              max="9999-12-31"
              value={day}
              onChange={(event) => setDay(event.target.value)}
              className={`${textField} mt-1 w-full`}
            />
          </label>
          <label className="font-medium">
            Time <span className="font-normal">(optional)</span>
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className={`${textField} mt-1 w-full`}
            />
          </label>
        </div>
        {time && (
          <label className="font-medium">
            How long
            <select
              value={length}
              onChange={(event) => setLength(Number(event.target.value))}
              className={`${textField} mt-1 w-full`}
            >
              {lengths.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${bigButton} bg-todo text-on-type`}>
            Save
          </button>
          {text !== null && due && (
            <button type="button" onClick={() => onSave(null, length, name)} className={`${bigButton} bg-surface`}>
              Remove the time
            </button>
          )}
          {onOpenNote && (
            <button type="button" onClick={onOpenNote} className={`${bigButton} bg-surface`}>
              Open neote
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
