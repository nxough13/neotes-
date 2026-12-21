import Dexie, { type EntityTable } from "dexie";
import type { JSONContent } from "@tiptap/react";
import type { NoteType } from "./noteTypes";

export type Note = {
  id: string;
  type: NoteType;
  title: string;
  /** The Tiptap document. Null until something is typed. */
  content: JSONContent | null;
  color: string | null;
  pinned: boolean;
  tags: string[];
  /** Reviewers only, as yyyy-mm-dd. */
  examDate?: string | null;
  createdAt: number;
  updatedAt: number;
  /** Set while the note is in the Trash. */
  deletedAt: number | null;
};

/** Older copies of a note, for the history screen in Phase 4. */
export type NoteVersion = {
  id: string;
  noteId: string;
  title: string;
  content: JSONContent | null;
  savedAt: number;
};

export const db = new Dexie("neotes") as Dexie & {
  notes: EntityTable<Note, "id">;
  noteVersions: EntityTable<NoteVersion, "id">;
};

// Only the fields used for lookups are listed. To change this, add a version(2).
db.version(1).stores({
  notes: "id, type, updatedAt, deletedAt",
  noteVersions: "id, noteId, savedAt",
});

export type NoteChanges = Partial<Omit<Note, "id" | "createdAt" | "updatedAt">>;

export async function createNote(
  type: NoteType,
  start: { title?: string; content?: JSONContent | null } = {},
): Promise<string> {
  const now = Date.now();
  const id = crypto.randomUUID();
  await db.notes.add({
    id,
    type,
    title: start.title ?? "",
    content: start.content ?? null,
    color: null,
    pinned: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });
  return id;
}

export async function updateNote(id: string, changes: NoteChanges) {
  await db.notes.update(id, { ...changes, updatedAt: Date.now() });
}

/** Still exactly as "+" made it. */
export const isUntouched = (note: Note) => note.updatedAt === note.createdAt;

/** Removes a note that was opened with "+" and left without ever being changed. */
export async function discardIfUntouched(id: string) {
  await db.transaction("rw", db.notes, async () => {
    const note = await db.notes.get(id);
    if (note && isUntouched(note)) {
      await db.notes.delete(id);
    }
  });
}
