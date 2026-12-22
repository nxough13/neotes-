import type { JSONContent } from "@tiptap/react";
import { createNote, updateNote, type Note } from "./db";
import type { NoteType } from "./noteTypes";

/** Kinds that can be saved as a template. Never passwords, so accounts are not copied by accident. */
export const templatable = (note: Note) =>
  !note.template && !["password", "word", "schedule"].includes(note.type);

/** Item settings a template never carries: ticks, times, reminders, repeats and snoozes. */
const fresh = (node: JSONContent): JSONContent => {
  const copy: JSONContent = { ...node };
  if (node.type === "taskItem")
    copy.attrs = {
      ...node.attrs,
      checked: false,
      due: null,
      minutes: null,
      remind: null,
      repeat: null,
      snooze: null,
    };
  if (node.marks) {
    // What Quick capture marked as added means nothing in a template.
    const marks = node.marks.filter((mark) => mark.type !== "addedTo");
    if (marks.length) copy.marks = marks;
    else delete copy.marks;
  }
  if (node.content) copy.content = node.content.map(fresh);
  return copy;
};

export const freshContent = (content: JSONContent | null) =>
  content ? fresh(content) : null;

/** A template made from a neote, which stays as it is. Returns the template's id. */
export async function saveAsTemplate(note: Note) {
  const id = await createNote(note.type, {});
  // Saved as a change, so it syncs.
  await updateNote(id, {
    title: note.title || "Untitled template",
    content: freshContent(note.content),
    color: note.color,
    template: true,
  });
  return id;
}

/** Saved templates of a kind, newest first. */
export const templatesOf = (notes: Note[], type: NoteType) =>
  notes
    .filter(
      (note) =>
        note.template &&
        note.type === type &&
        !note.deletedAt &&
        !note.conflictOf,
    )
    .sort((a, b) => b.createdAt - a.createdAt);

/** How a neote made from a template starts. The template is not changed. */
export const startFrom = (template: Note) => ({
  title: template.title,
  content: freshContent(template.content),
});
