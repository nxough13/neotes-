import Dexie, { type EntityTable } from "dexie";
import type { JSONContent } from "@tiptap/react";
import { findTags } from "./noteText";
import type { NoteColor, NoteType } from "./noteTypes";

export type Note = {
  id: string;
  type: NoteType;
  title: string;
  /** The Tiptap document. Null until something is typed. */
  content: JSONContent | null;
  /** Null means the color of its type. */
  color: NoteColor | null;
  pinned: boolean;
  /** Read from the #words in the title and text on every save. */
  tags: string[];
  /** Reviewers only, as yyyy-mm-dd. */
  examDate?: string | null;
  /** Set on the other version of a note that was changed on two devices at once: that note's id. */
  conflictOf?: string | null;
  /** Never sent online. */
  deviceOnly?: boolean;
  createdAt: number;
  updatedAt: number;
  /** Set while the note is in the Trash. */
  deletedAt: number | null;
  /** Set while the note is archived: off the home screen, still in search. */
  archivedAt?: number | null;
  /** A template the person saved: offered under "+", never listed with the neotes. */
  template?: boolean;
};

/** The built-in Quick capture page. It is a note underneath, so it syncs, but it is never listed. */
export const QUICK_ID = "9c1c0000-0000-4000-8000-00000000c0de";

/** The id 1.9.0 used. The online table only takes ids shaped like UUIDs, so it never synced. */
export const OLD_QUICK_ID = "quick-capture";

/** Only ids shaped like this can be saved online. */
export const syncableId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/** In use: not in the Trash and not archived. Archived neotes' reminders, classes and exams rest too. */
export const isLive = (note: Note) =>
  !note.deletedAt && !note.archivedAt && !note.template;

/** An older copy of a note, for its history. */
export type NoteVersion = {
  id: string;
  noteId: string;
  type: NoteType;
  title: string;
  content: JSONContent | null;
  /** When the note last looked like this. */
  savedAt: number;
};

/** What this device and the online copy last agreed on, to tell who changed what. */
export type SyncedNote = { id: string; rev: number; base: Note | null };

/** One row: the account, and the last online change this device has seen. */
export type SyncState = {
  key: "state";
  userId: string;
  cursor: number;
  /** The account may be gone (removed, or signed out by the server), so the neotes here may be the only copy. */
  maybeGone?: boolean;
};

/** When a note was last looked at on this device, for the "not opened in a while" reminder. */
export type OpenedNote = { id: string; at: number; muted?: boolean };

export type Setting = {
  key: "unopened";
  on: boolean;
  days: number;
  snoozedUntil: number;
};

/** One row: the key that opens the saved passwords, scrambled with the PIN. See vault.ts. */
export type Vault = {
  key: "vault";
  salt: string;
  rounds: number;
  iv: string;
  data: string;
};

export const db = new Dexie("neotes") as Dexie & {
  notes: EntityTable<Note, "id">;
  noteVersions: EntityTable<NoteVersion, "id">;
  synced: EntityTable<SyncedNote, "id">;
  syncState: EntityTable<SyncState, "key">;
  opened: EntityTable<OpenedNote, "id">;
  settings: EntityTable<Setting, "key">;
  vault: EntityTable<Vault, "key">;
};

// Only the fields used for lookups are listed. To change this, add a version(2).
db.version(1).stores({
  notes: "id, type, updatedAt, deletedAt",
  noteVersions: "id, noteId, savedAt",
});

// Finds a note's newest older copy without reading all of them.
db.version(2).stores({ noteVersions: "id, noteId, savedAt, [noteId+savedAt]" });

db.version(3).stores({ synced: "id", syncState: "key" });

db.version(4).stores({ opened: "id", settings: "key", vault: "key" });

const VERSION_GAP_MS = 10 * 60_000;
const KEEP_MS = 30 * 24 * 60 * 60_000;

export type NoteChanges = Partial<Omit<Note, "id" | "createdAt" | "updatedAt">>;

export async function createNote(
  type: NoteType,
  start: {
    title?: string;
    content?: JSONContent | null;
    deviceOnly?: boolean;
    id?: string;
  } = {},
): Promise<string> {
  const now = Date.now();
  const id = start.id ?? crypto.randomUUID();
  // These were filled in before they were made (a name, a PIN, accounts), so they are kept even
  // when nothing is changed afterwards. See isUntouched.
  const filledIn = type === "password" || type === "schedule";
  await db.notes.add({
    id,
    type,
    title: start.title ?? "",
    content: start.content ?? null,
    color: null,
    pinned: false,
    tags: [],
    ...(start.deviceOnly && { deviceOnly: true }),
    createdAt: now,
    updatedAt: filledIn ? now + 1 : now,
    deletedAt: null,
  });
  return id;
}

export async function updateNote(id: string, changes: NoteChanges) {
  const editsText = "title" in changes || "content" in changes;
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const before = await db.notes.get(id);
    if (!before) return;
    // Always later than before, or a change right after making the note would not count as one.
    const updatedAt = Math.max(Date.now(), before.updatedAt + 1);
    const after = { ...before, ...changes, updatedAt };
    if (editsText) {
      after.tags = findTags(after.title, after.content);
      if (!isUntouched(before)) await keepVersion(before, VERSION_GAP_MS);
    }
    await db.notes.put(after);
  });
}

/** Keeps a copy of the note as it is now, for before a big change. */
export async function snapshot(id: string) {
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(id);
    if (note) await keepVersion(note, 0);
  });
}

/** Skips the copy if there is one from less than `gap` ago, or nothing has changed since. */
export async function keepVersion(note: Note, gap: number) {
  const newest = await versions(note.id).first();
  if (newest && note.updatedAt - newest.savedAt <= gap) return;
  await db.noteVersions.add({
    id: crypto.randomUUID(),
    noteId: note.id,
    type: note.type,
    title: note.title,
    content: note.content,
    savedAt: note.updatedAt,
  });
}

const versions = (noteId: string) =>
  db.noteVersions
    .where("[noteId+savedAt]")
    .between([noteId, Dexie.minKey], [noteId, Dexie.maxKey])
    .reverse();

/** Newest first. */
export const versionsOf = (noteId: string) => versions(noteId).toArray();

/** History and the Trash go back 30 days. Runs when Neotes starts. */
export async function removeExpired(now = Date.now()) {
  await db.transaction("rw", db.notes, db.noteVersions, db.opened, async () => {
    const expired = await db.notes
      .where("deletedAt")
      .between(1, now - KEEP_MS)
      .primaryKeys();
    await db.notes.bulkDelete(expired);
    await db.noteVersions.where("noteId").anyOf(expired).delete();
    await db.opened.bulkDelete(expired);
    await db.noteVersions
      .where("savedAt")
      .below(now - KEEP_MS)
      .delete();
  });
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

/**
 * Deletes neotes for good, with their history. Sync then deletes them online and on other devices,
 * because a neote that is gone here is sent as deleted.
 */
export async function deleteForever(ids: string[]) {
  await db.transaction("rw", db.notes, db.noteVersions, db.opened, async () => {
    await db.notes.bulkDelete(ids);
    await db.noteVersions.where("noteId").anyOf(ids).delete();
    await db.opened.bulkDelete(ids);
  });
}

/** Everything in the Trash, deleted for good. */
export async function emptyTrash() {
  const ids = await db.notes
    .filter((note) => Boolean(note.deletedAt))
    .primaryKeys();
  await deleteForever(ids);
  return ids.length;
}
