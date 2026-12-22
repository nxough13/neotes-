import { AlarmClock, ChevronLeft, ChevronRight, Link2 } from "lucide-react";
import { addDays, dayKey, timeText, weekOf } from "../lib/dates";
import type { Note } from "../lib/db";
import { noteColors } from "../lib/noteTypes";
import { sessionsOn, weekdayNames, wordsFor, type Schedule, type Session } from "../lib/schedule";

const clock = (minutes: number) => timeText(minutes).replace(/\s?[AP]M$/i, "");

type Props = {
  schedule: Schedule;
  day: string;
  now: Date;
  notes: Note[];
  onMove: (day: string) => void;
  onPick: (session: Session) => void;
  onOpenNote: (id: string) => void;
};

/** "in 25 min", "in 1 h 5 min" */
export function soonText(minutes: number) {
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${rest} min` : ""}`;
}

/** One day's classes as cards, with the next one called out. */
export function ScheduleDay({ schedule, day, now, notes, onMove, onPick, onOpenNote }: Props) {
  const words = wordsFor(schedule);
  const today = dayKey(now);
  const sessions = sessionsOn(schedule, day);
  const minute = now.getHours() * 60 + now.getMinutes();
  const current = day === today ? sessions.find((one) => !one.cancelled && one.start <= minute && one.end > minute) : undefined;
  const next = day === today ? sessions.find((one) => !one.cancelled && one.start > minute) : undefined;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center">
        <button type="button" aria-label="Week before" title="Week before" onClick={() => onMove(addDays(day, -7))} className="grid h-12 w-6 shrink-0 place-items-center rounded-button">
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden />
        </button>
        {weekOf(day).map((one, index) => {
          const selected = one === day;
          const count = sessionsOn(schedule, one).filter((session) => !session.cancelled).length;
          return (
            <button
              key={one}
              type="button"
              aria-pressed={selected}
              aria-label={`${weekdayNames[index]} ${Number(one.slice(8))}, ${count} ${count === 1 ? words.thing : words.things}`}
              onClick={() => onMove(one)}
              className={`flex min-w-0 flex-1 flex-col items-center rounded-button border-2 py-1 ${selected ? "border-ink bg-todo text-on-type" : "border-transparent"}`}
            >
              <span className="text-xs font-bold">{weekdayNames[index]}</span>
              <span className={`font-display leading-tight font-bold ${one === today && !selected ? "text-accent underline decoration-2" : ""}`}>
                {Number(one.slice(8))}
              </span>
              <span aria-hidden className="flex h-1.5 gap-0.5">
                {Array.from({ length: Math.min(count, 3) }, (_, dot) => (
                  <span key={dot} className={`size-1.5 rounded-full ${selected ? "bg-on-type" : "bg-accent"}`} />
                ))}
              </span>
            </button>
          );
        })}
        <button type="button" aria-label="Week after" title="Week after" onClick={() => onMove(addDays(day, 7))} className="grid h-12 w-6 shrink-0 place-items-center rounded-button">
          <ChevronRight size={18} strokeWidth={2.4} aria-hidden />
        </button>
      </div>

      {(current || next) && (
        <div className="flex items-center gap-2.5 rounded-tile border-2 border-accent bg-on-type px-3 py-2 text-white">
          <AlarmClock size={20} strokeWidth={2.4} aria-hidden className="shrink-0 text-accent" />
          <p className="min-w-0 text-sm">
            {current ? (
              <b>Now: {current.lesson.subject}, until {timeText(current.end)}</b>
            ) : (
              <b>
                Next: {next!.lesson.subject} {soonText(next!.start - minute)}
              </b>
            )}
            <span className="block truncate">
              {[(current ?? next)!.room, (current ?? next)!.lesson.mode].filter(Boolean).join(" · ")}
            </span>
          </p>
        </div>
      )}

      {sessions.length === 0 && (
        <p className="text-sm">
          No {words.things} on {weekdayNames[(new Date(`${day}T12:00`).getDay() + 6) % 7]}.
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {sessions.map((session) => {
          const { lesson, change } = session;
          const links = lesson.links.flatMap((id) => notes.find((note) => note.id === id && !note.deletedAt) ?? []);
          return (
            <li key={lesson.id} className={`flex rounded-tile border-2 border-ink text-on-type ${noteColors[lesson.color]} ${session.cancelled ? "opacity-60" : ""}`}>
              <button type="button" onClick={() => onPick(session)} className="flex min-w-0 flex-1 gap-3 rounded-tile p-2.5 text-left">
                <span className="w-11 shrink-0 text-sm leading-tight font-bold">
                  {clock(session.start)}
                  <span className="block font-normal">{clock(session.end)}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start gap-2">
                    <span className={`min-w-0 flex-1 font-display leading-tight font-bold ${session.cancelled ? "line-through" : ""}`}>
                      {lesson.subject}
                    </span>
                    {lesson.mode && (
                      <span className="shrink-0 rounded-full border-[1.5px] border-on-type bg-white px-2 text-[11px] leading-[18px] font-bold">
                        {lesson.mode}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-sm">{[lesson.room, lesson.teacher].filter(Boolean).join(" · ")}</span>
                  {change && (
                    <span className="mt-1 block rounded-chip bg-todo px-1.5 py-0.5 text-xs font-bold">
                      {session.cancelled
                        ? `Cancelled ${day === today ? "today" : "this day"}`
                        : `${day === today ? "Today" : "This day"} only: ${[
                            session.start !== lesson.start || session.end !== lesson.end
                              ? `${timeText(session.start)} to ${timeText(session.end)}`
                              : "",
                            session.room !== lesson.room ? `moved to ${session.room || "no room"}` : "",
                          ]
                            .filter(Boolean)
                            .join(", ") || "changed"}`}
                    </span>
                  )}
                </span>
              </button>
              {links.length > 0 && (
                <div className="flex shrink-0 flex-col justify-center gap-1 pr-2">
                  {links.slice(0, 2).map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      title={`Open ${note.title || "Untitled"}`}
                      onClick={() => onOpenNote(note.id)}
                      className="flex h-7 max-w-28 items-center gap-1 rounded-full border-[1.5px] border-on-type bg-white px-2 text-[11px] font-bold"
                    >
                      <Link2 size={12} strokeWidth={2.6} aria-hidden className="shrink-0" />
                      <span className="truncate">{note.title || "Untitled"}</span>
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
