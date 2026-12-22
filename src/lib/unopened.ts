import { useLiveQuery } from "dexie-react-hooks";
import { db, isLive, QUICK_ID, type Note } from "./db";

const DAY_MS = 86_400_000;
export const DEFAULT_DAYS = 15;
const SNOOZE_DAYS = 7;

export type Unopened = { note: Note; days: number };

/** What this device knows. A change made on another device counts as opened too. */
export function findUnopened(
  notes: Note[],
  opened: { id: string; at: number; muted?: boolean }[],
  afterDays: number,
  now = Date.now(),
): Unopened[] {
  const known = new Map(opened.map((entry) => [entry.id, entry]));
  return notes
    .filter(
      (note) =>
        isLive(note) && note.id !== QUICK_ID && !known.get(note.id)?.muted,
    )
    .map((note) => {
      const last = Math.max(note.updatedAt, known.get(note.id)?.at ?? 0);
      return { note, days: Math.floor((now - last) / DAY_MS) };
    })
    .filter(({ days }) => days >= afterDays)
    .sort((a, b) => b.days - a.days);
}

export async function markOpened(ids: string[]) {
  const at = Date.now();
  await db.transaction("rw", db.opened, async () => {
    for (const id of ids)
      await db.opened.put({ ...(await db.opened.get(id)), id, at });
  });
}

export async function setMuted(ids: string[], muted: boolean) {
  await db.transaction("rw", db.opened, async () => {
    for (const id of ids) {
      const entry = await db.opened.get(id);
      await db.opened.put({ at: 0, ...entry, id, muted });
    }
  });
}

export const useMuted = (id: string) =>
  useLiveQuery(async () => Boolean((await db.opened.get(id))?.muted), [id]) ??
  false;

type Reminder = { on: boolean; days: number; snoozedUntil: number };
const start: Reminder = { on: true, days: DEFAULT_DAYS, snoozedUntil: 0 };

/** Undefined until it has been read. */
export const useReminder = () =>
  useLiveQuery(async (): Promise<Reminder> => ({
    ...start,
    ...(await db.settings.get("unopened")),
  }));

export async function setReminder(changes: Partial<Reminder>) {
  await db.transaction("rw", db.settings, async () => {
    await db.settings.put({
      ...start,
      ...(await db.settings.get("unopened")),
      ...changes,
      key: "unopened",
    });
  });
}

export const snooze = () =>
  setReminder({ snoozedUntil: Date.now() + SNOOZE_DAYS * DAY_MS });

export const useOpened = () => useLiveQuery(() => db.opened.toArray());
