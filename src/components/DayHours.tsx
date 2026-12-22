import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { timeText, toDue } from "../lib/dates";
import { colorOf } from "../lib/noteTypes";
import { DEFAULT_MINUTES, layOut, taskKey, type Task } from "../lib/planner";
import type { ClassTime } from "../lib/schedule";
import { noteColors } from "../lib/noteTypes";
import { TickBox } from "./TickBox";

const HOUR_PX = 48;
const MIN_BLOCK_PX = 24;
/** Things dropped on the hours land on the quarter. */
const SNAP = 15;
const DAY = 24 * 60;
const px = (minutes: number) => (minutes / 60) * HOUR_PX;
const atMinute = (date: Date) => date.getHours() * 60 + date.getMinutes();

type Props = {
  day: string;
  /** Null when this is not today. */
  now: Date | null;
  tasks: Task[];
  /** Shown behind the to-dos, as dashed blocks. */
  classes: ClassTime[];
  unplanned: Task[];
  onPlan: (task: Task) => void;
  onCheck: (task: Task) => void;
  onNew: (start: number) => void;
  onMove: (task: Task, due: string) => void;
};

/** One day by the hour. To-dos can be dragged onto an hour, or tapped to pick a time. */
export function DayHours({ day, now, tasks, classes, unplanned, onPlan, onCheck, onNew, onMove }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const hours = useRef<HTMLDivElement>(null);
  /** `start` is null while it is held outside the hours. */
  const [drag, setDrag] = useState<{ task: Task; start: number | null } | null>(null);
  /** A drag ends with a click on the same thing, which must not open it. */
  const dragged = useRef(false);
  const stopDrag = useRef(() => {});

  const timed = tasks.filter((task) => task.start !== null);
  const loose = [...tasks.filter((task) => task.start === null), ...unplanned];

  useEffect(() => {
    // Starts at the first thing of the day, or now, with a bit of room above.
    const first = Math.min(
      ...timed.map((task) => task.start!),
      ...classes.map((one) => one.start),
      now ? atMinute(now) : 8 * 60,
    );
    scroller.current!.scrollTop = px(Math.max(0, first - 30));
    return () => stopDrag.current();
    // Only when a day opens. Moving things around must not scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startDrag = (event: ReactPointerEvent, task: Task, grabbedAt: number) => {
    dragged.current = false;
    if (event.button !== 0) return;
    const from = { x: event.clientX, y: event.clientY };
    let start: number | null = null;

    const move = (event: PointerEvent) => {
      if (!dragged.current && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5) return;
      dragged.current = true;
      const box = scroller.current!.getBoundingClientRect();
      if (event.clientY > box.bottom - 24) scroller.current!.scrollTop += 8;
      if (event.clientY < box.top + 24) scroller.current!.scrollTop -= 8;
      const inside =
        event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      const y = event.clientY - grabbedAt - hours.current!.getBoundingClientRect().top;
      const minutes = Math.round(((y / HOUR_PX) * 60) / SNAP) * SNAP;
      start = inside ? Math.min(Math.max(minutes, 0), DAY - SNAP) : null;
      setDrag({ task, start });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
      setDrag(null);
    };
    const drop = () => {
      stop();
      if (start !== null && !(task.day === day && task.start === start)) onMove(task, toDue(day, start));
    };
    stopDrag.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
  };

  const open = (task: Task) => {
    if (!dragged.current) onPlan(task);
    dragged.current = false;
  };

  const end = (task: Task, start: number) => Math.min(start + task.minutes, DAY);

  return (
    <>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto border-t-2 border-rule px-4">
        <div ref={hours} className="relative" style={{ height: px(DAY) }}>
          {Array.from({ length: 24 }, (_, hour) => (
            <button
              key={hour}
              type="button"
              aria-label={`New to-do at ${timeText(hour * 60)}`}
              title={`New to-do at ${timeText(hour * 60)}`}
              onClick={() => onNew(hour * 60)}
              style={{ top: px(hour * 60), height: HOUR_PX }}
              className="absolute inset-x-0 border-t-2 border-rule pt-0.5 text-left align-top text-xs -outline-offset-3 hover:bg-paper"
            >
              <span className="absolute top-0.5 left-0">{timeText(hour * 60)}</span>
            </button>
          ))}

          <div className="pointer-events-none absolute inset-y-0 right-0 left-16">
            {layOut(classes, (one) => [one.start, Math.max(one.end, one.start + 30)]).map(({ item: one, lane, lanes }) => (
              // Behind: a tap here still adds a to-do at that hour.
              <div
                key={`${one.note.id}/${one.lesson.id}`}
                aria-label={`Class: ${one.lesson.subject}, ${timeText(one.start)} to ${timeText(one.end)}${one.cancelled ? ", cancelled" : ""}`}
                style={{
                  top: px(one.start) + 1,
                  height: Math.max(px(one.end - one.start) - 2, MIN_BLOCK_PX),
                  left: `${(lane / lanes) * 100}%`,
                  width: `calc(${100 / lanes}% - 2px)`,
                }}
                className={`class-block absolute overflow-hidden rounded-button border-2 border-dashed border-ink/70 px-2 pt-0.5 text-left text-xs leading-5 font-bold ${noteColors[one.lesson.color]} ${
                  one.cancelled ? "line-through opacity-50" : ""
                }`}
              >
                <span className="relative block truncate">
                  {one.lesson.subject}
                  <span className="font-medium">{[one.room, one.lesson.mode].filter(Boolean).map((part) => ` · ${part}`)}</span>
                </span>
              </div>
            ))}
            {layOut(timed, (task) => [task.start!, Math.max(end(task, task.start!), task.start! + 30)]).map(
              ({ item: task, lane, lanes }) => {
                const height = Math.max(px(end(task, task.start!) - task.start!), MIN_BLOCK_PX);
                return (
                  <div
                    key={taskKey(task)}
                    onPointerDown={(event) =>
                      startDrag(event, task, event.clientY - event.currentTarget.getBoundingClientRect().top)
                    }
                    style={{
                      top: px(task.start!),
                      height,
                      left: `${(lane / lanes) * 100}%`,
                      width: `calc(${100 / lanes}% - 2px)`,
                    }}
                    className={`pointer-events-auto absolute flex grabbable touch-none items-start gap-1.5 overflow-hidden rounded-button border-2 border-ink px-1.5 text-on-type ${colorOf(task.note)} ${
                      drag?.task === task ? "opacity-40" : task.checked ? "opacity-70" : ""
                    }`}
                  >
                    <TickBox
                      small
                      on={task.checked}
                      label={`${task.text} is done`}
                      onClick={() => {
                        if (!dragged.current) onCheck(task);
                        dragged.current = false;
                      }}
                    />
                    <button
                      type="button"
                      title={`${task.text}, ${timeText(task.start!)}`}
                      onClick={() => open(task)}
                      className="h-full min-w-0 flex-1 grabbable text-left leading-5"
                    >
                      <span className={`block truncate text-sm font-bold ${task.checked ? "line-through" : ""}`}>
                        {task.text}
                      </span>
                      {height >= 44 && (
                        <span className="block truncate text-xs leading-4">
                          {timeText(task.start!)} to {timeText(end(task, task.start!) % DAY)} ·{" "}
                          {task.note.title || "Untitled"}
                        </span>
                      )}
                    </button>
                  </div>
                );
              },
            )}
            {drag && drag.start !== null && (
              <div
                style={{
                  top: px(drag.start),
                  height: Math.max(px(end(drag.task, drag.start) - drag.start), MIN_BLOCK_PX),
                }}
                className={`absolute inset-x-0 truncate rounded-button border-2 border-dashed border-ink px-2 text-sm leading-5 font-bold text-on-type ${colorOf(drag.task.note)}`}
              >
                {timeText(drag.start)} {drag.task.text}
              </div>
            )}
          </div>
          {now && (
            <div
              aria-hidden
              style={{ top: px(atMinute(now)) }}
              className="pointer-events-none absolute right-0 left-14 h-0.5 bg-accent"
            />
          )}
        </div>
      </div>

      <div className="m-3 mr-20 shrink-0 rounded-button border-2 border-dashed border-ink/50 px-2.5 py-1.5 text-sm">
        <p className="text-xs">{loose.length > 0 ? "No time yet. Drag onto an hour:" : "Tap an hour to add a to-do"}</p>
        {loose.length > 0 && (
          <ul className="mt-1 flex max-h-16 flex-wrap gap-1.5 overflow-y-auto">
            {loose.map((task) => (
              <li key={taskKey(task)} className="max-w-full">
                <button
                  type="button"
                  title={`${task.text}, in ${task.note.title || "Untitled"}`}
                  onPointerDown={(event) => startDrag(event, task, px(DEFAULT_MINUTES) / 4)}
                  onClick={() => open(task)}
                  className={`h-7 max-w-full grabbable touch-none truncate rounded-full border-2 border-ink px-2.5 text-xs font-bold text-on-type ${colorOf(task.note)} ${
                    task.checked ? "line-through opacity-70" : ""
                  }`}
                >
                  {task.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
