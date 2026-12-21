import { AlarmClock } from "lucide-react";
import { motion } from "motion/react";
import { colorOf } from "../lib/noteTypes";
import { markOpened, setMuted, snooze, type Unopened } from "../lib/unopened";

const SHOWN = 3;

type Props = { unopened: Unopened[]; onOpenAll: (ids: string[]) => void };

/** "Some neotes haven't been opened in a while", over the bottom of home. */
export function UnopenedAlert({ unopened, onOpenAll }: Props) {
  const ids = unopened.map(({ note }) => note.id);
  const button = "h-9 rounded-button border-2 border-white px-3 text-sm font-bold";
  return (
    <motion.section
      aria-label="Neotes you haven't opened in a while"
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      className="absolute inset-x-3 bottom-3 z-1 flex gap-2.5 rounded-tile border-[2.5px] border-accent bg-on-type p-3 text-sm text-white shadow-button"
    >
      <AlarmClock size={20} strokeWidth={2.4} aria-hidden className="shrink-0 text-accent" />
      <div className="flex min-w-0 flex-col gap-2">
        <p className="leading-snug">
          <b>Some neotes haven't been opened in a while.</b> Want to check and update them?
          {unopened.some(({ note }) => note.type === "password") && " Time to update any old passwords?"}
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {unopened.slice(0, SHOWN).map(({ note, days }) => (
            <li
              key={note.id}
              className={`flex max-w-full rounded-full px-2.5 py-0.5 text-xs font-bold text-on-type ${colorOf(note)}`}
            >
              <span className="truncate">{note.title || "Untitled"}</span>
              <span className="shrink-0 whitespace-pre">
                {" "}
                · {days} day{days === 1 ? "" : "s"}
              </span>
            </li>
          ))}
          {unopened.length > SHOWN && <li className="text-xs">and {unopened.length - SHOWN} more</li>}
        </ul>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              void markOpened(ids).catch(console.error);
              onOpenAll(ids);
            }}
            className={`${button} bg-white text-on-type`}
          >
            Open them
          </button>
          <button type="button" onClick={() => void snooze().catch(console.error)} className={button}>
            Snooze 7 days
          </button>
          <button
            type="button"
            title="Never remind about these neotes"
            onClick={() => void setMuted(ids, true).catch(console.error)}
            className="h-9 rounded-button px-1.5 text-sm font-bold"
          >
            Don't remind
          </button>
        </div>
      </div>
    </motion.section>
  );
}
