import type { Note } from "./db";
import { noteLines } from "./noteText";

export type Result = { note: Note; line: string | null };

/**
 * Notes containing every word typed. Title matches come first, then the newest. `inside` gives
 * the searchable lines of neotes whose text is not in their content, such as unlocked Passwords.
 */
export function searchNotes(
  notes: Note[],
  query: string,
  inside: ReadonlyMap<string, string[]> = new Map(),
): Result[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const has = (text: string) =>
    words.some((word) => text.toLowerCase().includes(word));

  return notes
    .filter((note) => !note.deletedAt)
    .flatMap((note) => {
      const lines =
        inside.get(note.id) ?? noteLines(note.content).map((line) => line.text);
      const all = [note.title, ...lines, ...note.tags.map((tag) => `#${tag}`)]
        .join("\n")
        .toLowerCase();
      if (!words.every((word) => all.includes(word))) return [];
      return { note, line: lines.find(has) ?? null, inTitle: has(note.title) };
    })
    .sort(
      (a, b) =>
        Number(b.inTitle) - Number(a.inTitle) ||
        b.note.updatedAt - a.note.updatedAt,
    );
}

export const sorts = {
  edited: {
    label: "Last edited",
    compare: (a: Note, b: Note) => b.updatedAt - a.updatedAt,
  },
  created: {
    label: "Newest",
    compare: (a: Note, b: Note) => b.createdAt - a.createdAt,
  },
  title: {
    label: "Title, A to Z",
    compare: (a: Note, b: Note) =>
      (a.title || "Untitled").localeCompare(b.title || "Untitled", undefined, {
        numeric: true,
      }),
  },
  type: {
    label: "Type",
    compare: (a: Note, b: Note) =>
      a.type.localeCompare(b.type) || b.updatedAt - a.updatedAt,
  },
} as const;

export type Sort = keyof typeof sorts;
