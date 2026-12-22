import { appendCapture, captureToNote, QUICK_TITLE } from "./capture";
import { createNote, db, isLive, updateNote, type Note } from "./db";

/** Where a quick capture can go: the Quick capture neote, a new Note, or a neote of these kinds. */
export const capturable = (note: Note) =>
  isLive(note) &&
  !note.conflictOf &&
  ["note", "blank", "todo", "grocery", "reviewer", "prompt"].includes(
    note.type,
  );

async function quickNoteId() {
  const found = await db.notes
    .filter(
      (note) =>
        isLive(note) &&
        !note.conflictOf &&
        note.type === "note" &&
        note.title === QUICK_TITLE,
    )
    .toArray();
  return (
    found.sort((a, b) => b.updatedAt - a.updatedAt)[0]?.id ??
    createNote("note", { title: QUICK_TITLE })
  );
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
  const id = target === "quick" ? await quickNoteId() : target;
  let title = QUICK_TITLE;
  await db.transaction("rw", db.notes, db.noteVersions, async () => {
    const note = await db.notes.get(id);
    if (!note) throw new Error("That neote is gone");
    title = note.title || "Untitled";
    const asTask = note.type === "todo" || note.type === "grocery";
    await updateNote(id, {
      content: appendCapture(note.content, text, asTask),
    });
  });
  return title;
}
