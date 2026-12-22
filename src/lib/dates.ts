/** Days are written as yyyy-mm-dd, always in local time. */
const pad = (n: number) => String(n).padStart(2, "0");

export const dayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function parseDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export function addDays(day: string, count: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + count);
  return dayKey(date);
}

/** The first of the month, `count` months away. */
export function addMonths(day: string, count: number): string {
  const date = parseDay(day);
  return dayKey(new Date(date.getFullYear(), date.getMonth() + count, 1));
}

/** Monday to Sunday. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((parseDay(day).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Every day of the month, after an empty place for each weekday before the 1st. */
export function monthOf(day: string): (string | null)[] {
  const first = addMonths(day, 0);
  const count = parseDay(addDays(addMonths(day, 1), -1)).getDate();
  return [
    ...Array.from({ length: (parseDay(first).getDay() + 6) % 7 }, () => null),
    ...Array.from({ length: count }, (_, index) => addDays(first, index)),
  ];
}

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** "In 12 days", counted in whole calendar days. */
export function examCountdown(day: string, today = new Date()): string {
  const days = daysBetween(dayKey(today), day);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days > 0 ? `In ${days} days` : "Done";
}

const time = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const shortDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});
const longDate = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});
const monthAndYear = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

/** `minutes` counts from midnight. */
export const timeText = (minutes: number) =>
  time.format(new Date(2000, 0, 1, 0, minutes));
export const weekdayText = (day: string) => weekdayName.format(parseDay(day));
export const dayText = (day: string) => longDate.format(parseDay(day));
export const monthText = (day: string) => monthAndYear.format(parseDay(day));

/** Short enough to sit next to a checklist item: "3:30 PM", "Thu 3:30 PM" or "Jan 4". */
export function dueText(due: string, today = dayKey(new Date())): string {
  const { day, start } = parseDue(due);
  const away = daysBetween(today, day);
  if (away === 0) return start === null ? "Today" : timeText(start);
  if (away > 0 && away < 7)
    return weekdayText(day) + (start === null ? "" : ` ${timeText(start)}`);
  return shortDate.format(parseDay(day));
}

/** When a to-do is planned: "2026-12-22", or "2026-12-22T15:30" with a time. */
export function parseDue(due: string): { day: string; start: number | null } {
  const [day, clock] = due.split("T");
  if (!clock) return { day, start: null };
  const [hours, minutes] = clock.split(":").map(Number);
  return { day, start: hours * 60 + minutes };
}

export const clockText = (minutes: number) =>
  `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

export const toDue = (day: string, start: number | null) =>
  start === null ? day : `${day}T${clockText(start)}`;
