import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, dayKey, dayText, timeText, weekOf } from "../lib/dates";
import { noteColors } from "../lib/noteTypes";
import { layOut } from "../lib/planner";
import { sessionsOn, shortName, weekdayNames, wordsFor, type Schedule, type Session, type Weekday } from "../lib/schedule";

const HOUR_PX = 40;
const clock = (minutes: number) => timeText(minutes).replace(/\s?[AP]M$/i, "");
/** "7a", "12p" */
const hourLabel = (hour: number) => `${hour % 12 || 12}${hour < 12 ? "a" : "p"}`;

type Props = {
  schedule: Schedule;
  /** Any day of the week shown. */
  day: string;
  now: Date;
  onMove: (day: string) => void;
  onAdd: (weekday: Weekday, start: number) => void;
  onPick: (session: Session) => void;
};

/** The week as a timetable, one column for each day. */
export function ScheduleWeek({ schedule, day, now, onMove, onAdd, onPick }: Props) {
  const words = wordsFor(schedule);
  const today = dayKey(now);
  const week = weekOf(day);
  const hasSunday = schedule.lessons.some((lesson) => lesson.days.includes(6));
  const days = hasSunday ? week : week.slice(0, 6);
  const sessions = days.map((one) => sessionsOn(schedule, one));

  const all = schedule.lessons;
  const from = Math.min(7, ...all.map((lesson) => Math.floor(lesson.start / 60)));
  const until = Math.max(17, ...all.map((lesson) => Math.ceil(lesson.end / 60)));
  const hours = Array.from({ length: until - from }, (_, index) => from + index);
  const top = (minutes: number) => ((minutes - from * 60) / 60) * HOUR_PX;
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const showNow = days.includes(today) && nowMinute >= from * 60 && nowMinute <= until * 60;

  const legend = [...new Map(all.map((lesson) => [shortName(lesson), lesson])).values()];
  const columns = { gridTemplateColumns: `1.75rem repeat(${days.length}, minmax(0, 1fr))` };

  return (
    <div>
      <div className="mb-1 flex items-center gap-1 text-sm">
        <button type="button" aria-label="Week before" title="Week before" onClick={() => onMove(addDays(day, -7))} className="grid size-8 place-items-center rounded-button">
          <ChevronLeft size={18} strokeWidth={2.4} aria-hidden />
        </button>
        <span className="font-bold">
          {week.includes(today) ? "This week" : `Week of ${dayText(week[0])}`}
        </span>
        <button type="button" aria-label="Week after" title="Week after" onClick={() => onMove(addDays(day, 7))} className="grid size-8 place-items-center rounded-button">
          <ChevronRight size={18} strokeWidth={2.4} aria-hidden />
        </button>
        {!week.includes(today) && (
          <button type="button" onClick={() => onMove(today)} className="ml-auto h-8 rounded-button border-2 border-ink px-2.5 font-bold">
            This week
          </button>
        )}
      </div>

      <div className="grid text-center" style={columns}>
        <span />
        {days.map((one, index) => (
          <span key={one} className="px-0.5 pb-1">
            <span
              className={`block rounded-chip py-0.5 text-xs font-bold ${one === today ? "bg-todo text-on-type" : ""}`}
            >
              {weekdayNames[index]}
            </span>
          </span>
        ))}
      </div>

      <div className="relative grid" style={{ ...columns, height: hours.length * HOUR_PX }}>
        <div className="relative">
          {hours.map((hour) => (
            <span key={hour} style={{ top: top(hour * 60) - 7 }} className="absolute left-0 text-[11px] leading-none opacity-75">
              {hourLabel(hour)}
            </span>
          ))}
        </div>
        {days.map((one, index) => (
          <div key={one} className="relative border-l border-rule">
            {hours.map((hour) => (
              <button
                key={hour}
                type="button"
                aria-label={`Add a ${words.thing} on ${weekdayNames[index]} at ${timeText(hour * 60)}`}
                title={`Add a ${words.thing} here`}
                onClick={() => onAdd(index as Weekday, hour * 60)}
                style={{ top: top(hour * 60), height: HOUR_PX }}
                className="absolute inset-x-0 border-t border-rule -outline-offset-2"
              />
            ))}
            {layOut(sessions[index], (session) => [session.start, Math.max(session.end, session.start + 30)]).map(
              ({ item: session, lane, lanes }) => (
                <button
                  key={session.lesson.id}
                  type="button"
                  title={`${session.lesson.subject}, ${timeText(session.start)} to ${timeText(session.end)}${session.room ? `, ${session.room}` : ""}${session.cancelled ? ", cancelled this day" : ""}`}
                  onClick={() => onPick(session)}
                  style={{
                    top: top(session.start) + 1,
                    height: Math.max(top(session.end) - top(session.start) - 2, 22),
                    left: `calc(${(lane / lanes) * 100}% + 2px)`,
                    width: `calc(${100 / lanes}% - 4px)`,
                  }}
                  className={`absolute overflow-hidden rounded-chip border-2 border-ink px-1 py-0.5 text-left text-[11px] leading-tight text-on-type ${noteColors[session.lesson.color]} ${
                    session.cancelled ? "line-through opacity-45" : ""
                  } ${session.change && !session.cancelled ? "outline-2 outline-offset-1 outline-todo" : ""}`}
                >
                  <b className="block truncate">{shortName(session.lesson)}</b>
                  <span className="block truncate">{clock(session.start)}</span>
                </button>
              ),
            )}
          </div>
        ))}
        {showNow && (
          <span aria-hidden style={{ top: top(nowMinute) }} className="pointer-events-none absolute right-0 left-6 h-0.5 bg-accent" />
        )}
      </div>

      {legend.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold">
          {legend.map((lesson) => (
            <li key={lesson.id} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-3 rounded-[3px] border-[1.5px] border-ink ${noteColors[lesson.color]}`} />
              <span title={lesson.subject}>{shortName(lesson)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
