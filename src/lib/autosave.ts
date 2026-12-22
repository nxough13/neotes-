import { useSyncExternalStore } from "react";
import { updateNote, type NoteChanges } from "./db";

const PAUSE_MS = 500;
/** Someone typing without a pause is still saved this often. */
const LONGEST_WAIT_MS = 2000;
const RESCUE_KEY = "neotes-unsaved";

export type SaveStatus = "saved" | "saving" | "error";

/** Changes not on disk yet. An entry stays here until it has been written. */
const pending = new Map<string, NoteChanges>();
let waitingSince = 0;
let writing: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
let status: SaveStatus = "saved";
const listeners = new Set<() => void>();

function setStatus(next: SaveStatus) {
  status = next;
  listeners.forEach((listener) => listener());
}

/** Whether something typed in this note is not in the database yet. */
export const hasUnsaved = (id: string) => pending.has(id);

/** Saves once typing has paused for half a second. */
export function saveSoon(id: string, changes: NoteChanges) {
  if (pending.size === 0) waitingSince = Date.now();
  pending.set(id, { ...pending.get(id), ...changes });
  setStatus("saving");
  clearTimeout(timer);
  const longest = waitingSince + LONGEST_WAIT_MS - Date.now();
  timer = setTimeout(saveNow, Math.max(0, Math.min(PAUSE_MS, longest)));
}

/** Writes everything that is waiting. Resolves when it is on disk, or kept for another try. */
export function saveNow(): Promise<void> {
  clearTimeout(timer);
  // One write at a time, so an older change can never land after a newer one.
  writing = writing.then(async () => {
    if (pending.size === 0) return;
    let failed = false;
    for (const [id, changes] of [...pending]) {
      try {
        await updateNote(id, changes);
        // If more was typed during the write, the entry was replaced and still has to be saved.
        if (pending.get(id) === changes) pending.delete(id);
      } catch (error) {
        console.error("Could not save the note", error);
        failed = true;
      }
    }
    waitingSince = Date.now();
    if (failed) setStatus("error");
    else if (pending.size === 0) setStatus("saved");
  });
  return writing;
}

/** Hiding, quitting or switching away saves at once instead of waiting for the pause. */
export function saveOnLeave() {
  window.addEventListener("blur", saveNow);
  document.addEventListener("visibilitychange", saveNow);
  window.addEventListener("pagehide", () => {
    // The database is too slow for a page that is closing, so leave a copy for the next start.
    if (pending.size > 0)
      localStorage.setItem(RESCUE_KEY, JSON.stringify([...pending]));
    void saveNow();
  });
}

/** Saves what was still waiting when Neotes last closed. Call before reading any notes. */
export async function rescueUnsaved() {
  const rescued = localStorage.getItem(RESCUE_KEY);
  if (!rescued) return;
  for (const [id, changes] of JSON.parse(rescued) as [string, NoteChanges][]) {
    await updateNote(id, changes);
  }
  localStorage.removeItem(RESCUE_KEY);
}

export function useSaveStatus() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}
