import { NOTIFY_BEFORE, wordsFor, type Schedule } from "../lib/schedule";
import { textField } from "./styles";

type Props = { schedule: Schedule; onChange: (changes: Partial<Schedule>) => void };

/** The dates and the two switches, when making a schedule and later in its settings. */
export function ScheduleOptions({ schedule, onChange }: Props) {
  const { things, thing } = wordsFor(schedule);
  const wrongWay = Boolean(schedule.starts && schedule.ends && schedule.ends < schedule.starts);

  const date = (label: string, key: "starts" | "ends", empty: string) => (
    <label className="min-w-0 font-medium">
      {label} <span className="font-normal">(optional)</span>
      <input
        type="date"
        max="9999-12-31"
        aria-describedby="schedule-dates"
        value={schedule[key] ?? ""}
        onChange={(event) => onChange({ [key]: event.target.value || null })}
        className={`${textField} mt-1 w-full`}
      />
      <span className="sr-only">{schedule[key] ? "" : empty}</span>
    </label>
  );

  const check = (label: string, key: "notify" | "inPlanner") => (
    <label className="flex items-start gap-3 font-medium">
      <input
        type="checkbox"
        checked={schedule[key]}
        onChange={(event) => onChange({ [key]: event.target.checked })}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
      {label}
    </label>
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {date("Starts", "starts", "No start date")}
        {date("Ends", "ends", "No end date")}
      </div>
      <p id="schedule-dates" role={wrongWay ? "alert" : undefined} className="-mt-1 text-sm">
        {wrongWay
          ? "The end date is before the start date."
          : schedule.ends
            ? `It stops repeating after the end date.`
            : `No end date: repeats every week until you delete it.`}
      </p>
      {check(`Be notified for each ${thing} (${NOTIFY_BEFORE} min before)`, "notify")}
      {check(`Show ${things} in Planner and Today strip`, "inPlanner")}
    </>
  );
}
