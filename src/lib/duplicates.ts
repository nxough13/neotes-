import type { Note } from "./db";

/**
 * Neotes with the same title get a small number, 1, 2, 3 in the order they were made, so the
 * numbers match on every device. Only shown, never part of the title.
 */
export function duplicateNumbers(notes: Note[]): Map<string, number> {
  const groups = new Map<string, Note[]>();
  for (const note of notes) {
    const title = note.title.trim().toLowerCase();
    if (note.deletedAt || !title) continue;
    groups.set(title, [...(groups.get(title) ?? []), note]);
  }
  const numbers = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      .forEach((note, index) => numbers.set(note.id, index + 1));
  }
  return numbers;
}
