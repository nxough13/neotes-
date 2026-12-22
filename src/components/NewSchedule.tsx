import { useState } from "react";
import { BookOpen, BriefcaseBusiness, CalendarRange } from "lucide-react";
import { newSchedule, templates, type Schedule, type Template } from "../lib/schedule";
import { ScheduleOptions } from "./ScheduleOptions";
import { bigButton, textField } from "./styles";

const icons = { classes: BookOpen, shifts: BriefcaseBusiness, blank: CalendarRange };

type Props = { onCreate: (title: string, schedule: Schedule) => void };

/** The first step of a Schedule neote: a template, a name and, if wanted, the semester's dates. */
export function NewSchedule({ onCreate }: Props) {
  const [template, setTemplate] = useState<Template>("classes");
  const [title, setTitle] = useState(templates.classes.title);
  const [schedule, setSchedule] = useState(() => newSchedule("classes", null, null));

  const pick = (next: Template) => {
    // A name the person typed stays.
    if (Object.values(templates).some((one) => one.title === title)) setTitle(templates[next].title);
    setTemplate(next);
    setSchedule({ ...schedule, template: next });
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate(title.trim() || templates[template].title, schedule);
      }}
    >
      <h3 className="font-display font-bold">Pick a template</h3>
      <ul className="flex flex-col gap-2">
        {(Object.keys(templates) as Template[]).map((option) => {
          const Icon = icons[option];
          const on = option === template;
          return (
            <li key={option}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => pick(option)}
                className={`flex w-full items-center gap-3 rounded-button border-2 px-3 py-2 text-left ${
                  on ? "border-ink bg-schedule text-on-type" : "border-rule"
                }`}
              >
                <Icon size={20} strokeWidth={2.4} aria-hidden className="shrink-0" />
                <span className="min-w-0">
                  <span className="block font-bold">{templates[option].name}</span>
                  <span className="block text-sm leading-snug">{templates[option].hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <label className="font-medium">
        Name
        <input
          type="text"
          autoComplete="off"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`${textField} mt-1 w-full`}
        />
      </label>

      <ScheduleOptions schedule={schedule} onChange={(changes) => setSchedule({ ...schedule, ...changes })} />

      <button type="submit" className={`${bigButton} self-end bg-accent text-on-type`}>
        Create schedule
      </button>
    </form>
  );
}
