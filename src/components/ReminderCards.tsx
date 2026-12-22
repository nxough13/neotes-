import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, X } from "lucide-react";
import { dueText, toDue } from "../lib/dates";
import { editTask, taskKey, type Task } from "../lib/planner";
import { isMissed, repeats, snoozeOptions } from "../lib/reminders";

type Props = {
  /** Reminders that went off and are not done. */
  ringing: Task[];
  now: Date;
  onOpenNote: (id: string) => void;
};

const SHOWN = 2;

/** Reminders that are going off, with Done and Snooze. They stay until handled. */
export function ReminderCards({ ringing, now, onOpenNote }: Props) {
  const [snoozing, setSnoozing] = useState<string | null>(null);
  const shown = ringing.slice(0, SHOWN);
  const act = (task: Task, plan: Parameters<typeof editTask>[1]) => {
    setSnoozing(null);
    void editTask(task, plan).catch(console.error);
  };

  return (
    <div
      role="region"
      aria-label="Reminders"
      className="pointer-events-none absolute right-3 bottom-12 left-3 z-20 flex flex-col items-end gap-2"
    >
      <AnimatePresence initial={false}>
        {shown.map((task) => {
          const key = taskKey(task);
          const missed = isMissed(task, now);
          const due = task.day ? dueText(toDue(task.day, task.start)) : "";
          return (
            <motion.div
              key={key}
              layout
              role="alert"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto w-full max-w-80 rounded-tile border-2 border-ink bg-surface p-2.5 shadow-button"
            >
              <div className="flex items-start gap-2">
                <Bell size={18} strokeWidth={2.4} aria-hidden className="mt-0.5 shrink-0 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="font-display leading-tight font-bold wrap-anywhere">{task.text}</p>
                  <p className="text-xs">
                    {missed && <b className="text-accent">Missed · </b>}
                    {task.start === null ? "Due" : "At"} {due}
                    {task.repeat && ` · ${repeats[task.repeat].toLowerCase()}`}
                    {task.note.title && ` · ${task.note.title}`}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Stop reminding"
                  title="Stop reminding (keeps the to-do)"
                  onClick={() => act(task, { remind: null })}
                  className="grid size-7 shrink-0 place-items-center rounded-button"
                >
                  <X size={16} strokeWidth={2.6} aria-hidden />
                </button>
              </div>
              {snoozing === key ? (
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Snooze for">
                  {snoozeOptions(now).map(([label, until]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => act(task, { snooze: until })}
                      className="h-8 rounded-button border-2 border-ink px-2.5 text-sm font-bold"
                    >
                      {label}
                    </button>
                  ))}
                  <button type="button" onClick={() => setSnoozing(null)} className="h-8 px-1.5 text-sm underline">
                    Back
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => act(task, { checked: true })}
                    className="h-8 rounded-button border-2 border-ink bg-todo px-3 text-sm font-bold text-on-type"
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnoozing(key)}
                    className="h-8 rounded-button border-2 border-ink px-3 text-sm font-bold"
                  >
                    Snooze
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenNote(task.note.id)}
                    className="h-8 rounded-button border-2 border-ink px-3 text-sm font-bold"
                  >
                    Open
                  </button>
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
      {ringing.length > SHOWN && (
        <p className="pointer-events-auto rounded-full border-2 border-ink bg-surface px-2.5 text-xs font-bold">
          and {ringing.length - SHOWN} more
        </p>
      )}
    </div>
  );
}
