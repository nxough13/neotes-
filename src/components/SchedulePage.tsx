import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Settings2 } from "lucide-react";
import { saveNow } from "../lib/autosave";
import { dayKey, dayText } from "../lib/dates";
import { db, updateNote } from "../lib/db";
import { readableNotes } from "../lib/readable";
import {
  changeDay,
  newLesson,
  scheduleDoc,
  scheduleIn,
  withoutOldChanges,
  wordsFor,
  type Lesson,
  type Schedule,
  type Session,
  type Weekday,
} from "../lib/schedule";
import { useNow } from "../lib/useNow";
import { LessonSheet } from "./LessonSheet";
import { PageFrame, type PageProps } from "./PageFrame";
import { ScheduleDay } from "./ScheduleDay";
import { ScheduleOptions } from "./ScheduleOptions";
import { ScheduleWeek } from "./ScheduleWeek";
import { SessionSheet } from "./SessionSheet";
import { IconButton } from "./IconButton";
import { Sheet } from "./Sheet";
import { bigButton } from "./styles";
import { TitleInput } from "./TitleInput";
import { useMiniGuide } from "../lib/guide";

const VIEW_KEY = "neotes-schedule-view";
type View = "week" | "day";

/** Changes the schedule as it is saved right now, so two quick changes cannot undo each other. */
async function editSchedule(noteId: string, edit: (schedule: Schedule) => Schedule) {
  await saveNow();
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(noteId);
    if (!note) return;
    const next = withoutOldChanges(edit(scheduleIn(note.content)), dayKey(new Date()));
    await updateNote(noteId, { content: scheduleDoc(next) });
  });
}

const datesText = (schedule: Schedule) => {
  const { starts, ends } = schedule;
  if (starts && ends) return `${dayText(starts)} to ${dayText(ends)}`;
  if (starts) return `From ${dayText(starts)}, no end date`;
  if (ends) return `Until ${dayText(ends)}`;
  return "No end date";
};

type Open =
  | { kind: "lesson"; lesson: Lesson; isNew: boolean }
  | { kind: "session"; session: Session }
  | { kind: "settings" }
  | null;

/** A week that repeats: classes, shifts or any routine. */
export function SchedulePage(props: PageProps) {
  useMiniGuide("schedule");
  const { note, onOpen } = props;
  const schedule = scheduleIn(note.content);
  const words = wordsFor(schedule);
  const now = useNow();
  const notes = useLiveQuery(readableNotes, []) ?? [];
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "day" ? "day" : "week"));
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [open, setOpen] = useState<Open>(null);

  const edit = (change: (schedule: Schedule) => Schedule) =>
    void editSchedule(note.id, change).catch(console.error);
  const show = (next: View) => {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  };
  const add = (start?: number, days?: Weekday[]) =>
    setOpen({ kind: "lesson", lesson: { ...newLesson(start, days), color: nextColor(schedule) }, isNew: true });
  const count = schedule.lessons.length;

  return (
    <PageFrame
      {...props}
      buttons={<IconButton icon={Settings2} label="Schedule settings" onClick={() => setOpen({ kind: "settings" })} />}
      sheet={
        open?.kind === "lesson" ? (
          <LessonSheet
            key="lesson"
            schedule={schedule}
            lesson={open.lesson}
            isNew={open.isNew}
            notes={notes}
            onClose={() => setOpen(null)}
            onSave={(lesson) => {
              setOpen(null);
              edit((now) => ({
                ...now,
                lessons: open.isNew ? [...now.lessons, lesson] : now.lessons.map((one) => (one.id === lesson.id ? lesson : one)),
              }));
            }}
            onRemove={() => {
              setOpen(null);
              edit((now) => ({
                ...now,
                lessons: now.lessons.filter((one) => one.id !== open.lesson.id),
                changes: now.changes.filter((one) => one.lessonId !== open.lesson.id),
              }));
            }}
          />
        ) : open?.kind === "session" ? (
          <SessionSheet
            key="session"
            schedule={schedule}
            session={open.session}
            notes={notes}
            onClose={() => setOpen(null)}
            onEdit={() => setOpen({ kind: "lesson", lesson: open.session.lesson, isNew: false })}
            onOpenNote={(id) => {
              setOpen(null);
              onOpen(id);
            }}
            onChangeDay={(change) => {
              setOpen(null);
              edit((now) => changeDay(now, open.session.lesson.id, open.session.day, change));
            }}
          />
        ) : open?.kind === "settings" ? (
          <Sheet key="settings" title="Schedule settings" onClose={() => setOpen(null)}>
            <div className="flex flex-col gap-3">
              <ScheduleOptions schedule={schedule} onChange={(changes) => edit((now) => ({ ...now, ...changes }))} />
              <button type="button" onClick={() => setOpen(null)} className={`${bigButton} self-end bg-todo text-on-type`}>
                Done
              </button>
            </div>
          </Sheet>
        ) : null
      }
    >
      <div className="flex min-h-full flex-col px-4 pt-4 pb-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <TitleInput note={note} onNext={() => {}} />
          </div>
          <div role="group" aria-label="Show" className="mt-1 flex shrink-0 overflow-hidden rounded-button border-2 border-ink">
            {(["week", "day"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === view}
                onClick={() => show(option)}
                className={`h-8 px-2.5 text-sm font-bold -outline-offset-3 ${option === view ? "bg-todo text-on-type" : ""}`}
              >
                {option === "week" ? "Week" : "Day"}
              </button>
            ))}
          </div>
        </div>
        <p className="mb-2 text-xs font-bold opacity-75">
          {datesText(schedule)} · repeats weekly · {count} {count === 1 ? words.thing : words.things}
          {!schedule.notify && " · no notifications"}
        </p>

        {count === 0 && view === "week" && (
          <p className="mb-2 rounded-button border-2 border-dashed border-rule p-2 text-sm">
            Tap any empty slot to add a {words.thing} there, with that day and time filled in.
          </p>
        )}

        {view === "week" ? (
          <ScheduleWeek
            schedule={schedule}
            day={day}
            now={now}
            onMove={setDay}
            onAdd={(weekday, start) => add(start, [weekday])}
            onPick={(session) => setOpen({ kind: "session", session })}
          />
        ) : (
          <ScheduleDay
            schedule={schedule}
            day={day}
            now={now}
            notes={notes}
            onMove={setDay}
            onPick={(session) => setOpen({ kind: "session", session })}
            onOpenNote={onOpen}
          />
        )}

        <div className="sticky bottom-0 mt-auto flex justify-end pt-3">
          <button type="button" onClick={() => add()} className={`${bigButton} flex items-center gap-1.5 bg-accent text-on-type`}>
            <Plus size={18} strokeWidth={3} aria-hidden />
            Add {words.thing}
          </button>
        </div>
      </div>
    </PageFrame>
  );
}

/** Each new class gets the next color, so neighbors look different. */
function nextColor(schedule: Schedule): Lesson["color"] {
  const colors: Lesson["color"][] = ["green", "blue", "coral", "lilac", "yellow", "pink"];
  return colors[schedule.lessons.length % colors.length];
}
