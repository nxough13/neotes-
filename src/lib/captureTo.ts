import type { JSONContent } from "@tiptap/react";
import { appendCapture, captureToNote, QUICK_TITLE } from "./capture";
import {
  createNote,
  db,
  deleteForever,
  isLive,
  OLD_QUICK_ID,
  QUICK_ID,
  updateNote,
  type Note,
} from "./db";
import { inlineText } from "./noteText";
import { readableNotes } from "./readable";

/** Where a capture can be added: a new Note, or a neote of these kinds. */
export const capturable = (note: Note) =>
  isLive(note) &&
  note.id !== QUICK_ID &&
  !note.conflictOf &&
  ["note", "blank", "todo", "grocery", "reviewer", "prompt"].includes(
    note.type,
  );

/** Makes the Quick capture page if this device has none yet. Left untouched, it is not sent online. */
export async function ensureQuick() {
  // The page as 1.9.0 kept it moves over whole, with what was marked as added.
  const old = await db.notes.get(OLD_QUICK_ID);
  if (old && !(await db.notes.get(QUICK_ID))) {
    await createNote("note", { id: QUICK_ID, title: QUICK_TITLE }).catch(
      () => {},
    );
    await updateNote(QUICK_ID, { content: old.content });
    await deleteForever([OLD_QUICK_ID]);
  }
  if (!(await db.notes.get(QUICK_ID)))
    await createNote("note", { id: QUICK_ID, title: QUICK_TITLE }).catch(
      () => {},
    );
  // In the Trash or archived from an older version: the page is always in use.
  const note = await db.notes.get(QUICK_ID);
  if (note && (note.deletedAt || note.archivedAt || note.title !== QUICK_TITLE))
    await updateNote(QUICK_ID, {
      deletedAt: null,
      archivedAt: null,
      title: QUICK_TITLE,
    });
}

/** Saves a capture. `target` is a neote's id, "quick" or "new". Returns where it went, for the message. */
export async function saveCapture(
  text: string,
  target: string,
): Promise<string> {
  if (target === "new") {
    const { title, content } = captureToNote(text);
    const id = await createNote("note");
    // Saved as a change, so it syncs like anything typed in Neotes.
    await updateNote(id, { title, content });
    return "a new Note";
  }
  if (target === "quick") await ensureQuick();
  const id = target === "quick" ? QUICK_ID : target;
  let title = QUICK_TITLE;
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(id);
    if (!note) throw new Error("That neote is gone");
    title = id === QUICK_ID ? QUICK_TITLE : note.title || "Untitled";
    const asTask = note.type === "todo" || note.type === "grocery";
    await updateNote(id, {
      content: appendCapture(note.content, text, asTask),
    });
  });
  return title;
}

/** Each line or list point of a page, as text. */
export function linesOf(content: JSONContent | null): string[] {
  const lines: string[] = [];
  const walk = (node: JSONContent) => {
    if (node.type === "listItem" || node.type === "taskItem") {
      const text = (node.content ?? [])
        .filter((child) => child.type === "paragraph")
        .map(inlineText)
        .join("\n")
        .trim();
      if (text) lines.push(text);
      (node.content ?? [])
        .filter((child) => child.type !== "paragraph")
        .forEach(walk);
      return;
    }
    if (node.type === "paragraph" || node.type === "heading") {
      const text = inlineText(node).trim();
      if (text) lines.push(text);
      return;
    }
    (node.content ?? []).forEach(walk);
  };
  if (content) walk(content);
  return lines;
}

/**
 * Neotes that belong in the Quick capture page: the "Quick capture" neotes older versions made
 * (archived ones too), and copies left when two devices changed the page at once.
 */
export const strayCapture = (note: Note) =>
  note.id !== QUICK_ID &&
  !note.deletedAt &&
  (note.conflictOf === QUICK_ID ||
    note.conflictOf === OLD_QUICK_ID ||
    note.id === OLD_QUICK_ID ||
    (note.type === "note" &&
      !note.conflictOf &&
      note.title.trim().toLowerCase() === QUICK_TITLE.toLowerCase()));

/** Copies of the page itself, rather than neotes someone made. */
const fromClash = (note: Note) =>
  note.id === OLD_QUICK_ID ||
  note.conflictOf === QUICK_ID ||
  note.conflictOf === OLD_QUICK_ID;

let gathering = false;

/** Moves stray captures into the page, skipping lines it already has. The old neotes go to the Trash. */
export async function gatherCaptures() {
  if (gathering) return;
  gathering = true;
  try {
    const strays = (await readableNotes())
      .filter(strayCapture)
      .sort((a, b) => a.createdAt - b.createdAt);
    if (strays.length === 0) return;
    await ensureQuick();
    await db.transaction("rw", db.notes, db.noteVersions, async () => {
      const page = (await db.notes.get(QUICK_ID))!;
      let content = page.content;
      const have = new Set(linesOf(content));
      for (const stray of strays)
        for (const line of linesOf(stray.content))
          if (!have.has(line)) {
            have.add(line);
            content = appendCapture(content, line, false);
          }
      if (content !== page.content) await updateNote(QUICK_ID, { content });
      const now = Date.now();
      for (const stray of strays)
        if (!fromClash(stray))
          await updateNote(stray.id, { deletedAt: now, archivedAt: null });
    });
    // Copies from a clash were never anyone's neote.
    await deleteForever(strays.filter(fromClash).map((n) => n.id));
  } finally {
    gathering = false;
  }
}
