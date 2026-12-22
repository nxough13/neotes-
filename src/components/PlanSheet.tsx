import { useState } from "react";
import { clockText, dayKey, dueText, parseDue, toDue } from "../lib/dates";
import { DEFAULT_REMIND, parseWhen, remindOptions, repeats, type Repeat } from "../lib/reminders";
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

export type Reminding = { remind: number | null; repeat: Repeat | null };

type Props = {
  /** The to-do, or null to write a new one. */
  text: string | null;
  due: string | null;
  minutes: number | null;
  remind?: number | null;
  repeat?: Repeat | null;
  onSave: (due: string | null, minutes: number, text: string, extra: Reminding) => void;
  onOpenNote?: () => void;
  onClose: () => void;
};

/** Picks when a to-do happens. */
export function PlanSheet({ text, due, minutes, remind: startRemind, repeat: startRepeat, onSave, onOpenNote, onClose }: Props) {
  const planned = due ? parseDue(due) : { day: dayKey(new Date()), start: null };
  const [name, setName] = useState(text ?? "");
  const [day, setDay] = useState(planned.day);
  const [time, setTime] = useState(planned.start === null ? "" : clockText(planned.start));
  const [length, setLength] = useState(minutes ?? DEFAULT_MINUTES);
  // A new plan reminds at the time. An old one keeps what it had.
  const [remind, setRemind] = useState<number | null>(due ? (startRemind ?? null) : DEFAULT_REMIND);
  const [repeat, setRepeat] = useState<Repeat | null>(startRepeat ?? null);
  const [words, setWords] = useState("");
  const understood = words.trim() ? parseWhen(words, new Date()) : null;

  /** Typing "tomorrow 6pm" fills in the day, time and repeat. */
  const typeWhen = (value: string) => {
    setWords(value);
    const found = value.trim() ? parseWhen(value, new Date()) : null;
    if (!found) return;
    const when = parseDue(found.due);
    setDay(when.day);
    setTime(when.start === null ? "" : clockText(when.start));
    if (found.repeat) setRepeat(found.repeat);
  };

  return (
    <Sheet title={text === null ? "New to-do" : "Plan a time"} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const start = time ? parseDue(`${day}T${time}`).start : null;
          onSave(toDue(day, start), length, name.trim(), { remind, repeat });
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
        <label className="font-medium">
          When <span className="font-normal">(type it, or pick below)</span>
          <input
            type="text"
            autoComplete="off"
            autoFocus={text !== null}
            placeholder="tomorrow 6pm, fri 9am, every monday 8am"
            aria-describedby="plan-understood"
            value={words}
            onChange={(event) => typeWhen(event.target.value)}
            onKeyDown={(event) => {
              // Enter in this box saves when it was understood.
              if (event.key === "Enter" && !understood) event.preventDefault();
            }}
            className={`${textField} mt-1 w-full`}
          />
          <span id="plan-understood" aria-live="polite" className="mt-1 block text-sm font-normal">
            {!words.trim()
              ? ""
              : understood
                ? `${dueText(understood.due)}${understood.repeat ? `, ${repeats[understood.repeat].toLowerCase()}` : ""}`
                : "Not sure when that is. Try \"tomorrow 6pm\" or pick below."}
          </span>
        </label>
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
            Duration <span className="font-normal">(how long its block is in the Planner)</span>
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
        <div className="grid grid-cols-2 gap-3">
          <label className="font-medium">
            Remind me
            <select
              value={remind === null ? "none" : time ? remind : 0}
              onChange={(event) => setRemind(event.target.value === "none" ? null : Number(event.target.value))}
              className={`${textField} mt-1 w-full`}
            >
              <option value="none">No reminder</option>
              {time ? (
                remindOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))
              ) : (
                <option value={0}>That morning, 9 AM</option>
              )}
            </select>
          </label>
          <label className="font-medium">
            Repeats
            <select
              value={repeat ?? "none"}
              onChange={(event) => setRepeat(event.target.value === "none" ? null : (event.target.value as Repeat))}
              className={`${textField} mt-1 w-full`}
            >
              <option value="none">Never</option>
              {(Object.keys(repeats) as Repeat[]).map((value) => (
                <option key={value} value={value}>
                  {repeats[value]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {remind !== null && (
          <p className="-mt-1 text-sm">A Windows notification comes while Neotes is open or in the tray.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={`${bigButton} bg-todo text-on-type`}>
            Save
          </button>
          {text !== null && due && (
            <button type="button" onClick={() => onSave(null, length, name, { remind: null, repeat: null })} className={`${bigButton} bg-surface`}>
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
