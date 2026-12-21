import { CalendarDays } from "lucide-react";
import { dayKey, dayText, timeText } from "../lib/dates";
import { colorOf } from "../lib/noteTypes";
import { byTime, layOut, taskKey, type Task } from "../lib/planner";

/** How much of the strip a block needs to be readable, in percent. */
const MIN_WIDTH = 24;
const MAX_ROWS = 2;
const ROW_PX = 26;

type Props = { tasks: Task[]; now: Date; onOpen: () => void };

/** Today at a glance. Opens the planner. */
export function TodayStrip({ tasks, now, onOpen }: Props) {
  const today = dayKey(now);
  const mine = tasks.filter((task) => task.day === today).sort(byTime);
  const timed = mine.filter((task) => task.start !== null);
  const left = mine.filter((task) => !task.checked).length;

  // From 8 to 8, or longer when something is planned outside that.
  const from = Math.min(8, ...timed.map((task) => Math.floor(task.start! / 60)));
  const until = Math.max(20, ...timed.map((task) => Math.min(24, Math.ceil((task.start! + task.minutes) / 60))));
  const step = Math.ceil((until - from) / 4);
  const at = (minutes: number) => ((minutes / 60 - from) / (step * 4)) * 100;
  const spot = (task: Task): [number, number] => {
    const width = Math.max((task.minutes / 60 / (step * 4)) * 100, MIN_WIDTH);
    const start = Math.min(at(task.start!), 100 - width);
    return [start, start + width];
  };

  const placed = layOut(timed, spot);
  const shown = placed.filter(({ lane }) => lane < MAX_ROWS);
  const rows = Math.max(0, ...shown.map(({ lane }) => lane + 1));
  const unseen = mine.length - shown.length;
  const nowAt = at(now.getHours() * 60 + now.getMinutes());

  return (
    <button
      type="button"
      title="Open the planner (Ctrl+P)"
      onClick={onOpen}
      className="mx-4 mb-1 block shrink-0 rounded-tile border-2 border-ink bg-paper px-3 py-2 text-left"
    >
      <span className="flex items-center gap-1.5 text-sm">
        <CalendarDays size={16} strokeWidth={2.4} aria-hidden />
        <span className="font-display font-bold">Today · {dayText(today)}</span>
        <span className="ml-auto text-xs">
          {mine.length === 0 ? "Nothing planned" : left > 0 ? `${left} left` : "All done"}
        </span>
      </span>
      {timed.length > 0 && (
        <span className="relative mt-1 block" style={{ height: 16 + rows * ROW_PX }}>
          {[0, 1, 2, 3].map((tick) => (
            <span key={tick} className="absolute top-0 text-[11px] leading-4" style={{ left: `${tick * 25}%` }}>
              {timeText((from + tick * step) * 60).replace(/:00/, "")}
            </span>
          ))}
          {shown.map(({ item: task, lane }) => {
            const [start, end] = spot(task);
            return (
              <span
                key={taskKey(task)}
                style={{ left: `${start}%`, width: `calc(${end - start}% - 2px)`, top: 16 + lane * ROW_PX }}
                className={`absolute h-6 truncate rounded-chip border-2 border-ink px-1.5 text-xs leading-5 text-on-type ${colorOf(task.note)} ${
                  task.checked ? "line-through opacity-70" : ""
                }`}
              >
                <b>{timeText(task.start!).replace(/\s?[AP]M$/i, "")}</b> {task.text}
              </span>
            );
          })}
          {nowAt >= 0 && nowAt <= 100 && (
            <span aria-hidden className="absolute top-3.5 bottom-0 w-0.5 bg-accent" style={{ left: `${nowAt}%` }} />
          )}
        </span>
      )}
      {timed.length > 0 && unseen > 0 && <span className="block pt-0.5 text-xs">and {unseen} more</span>}
    </button>
  );
}
