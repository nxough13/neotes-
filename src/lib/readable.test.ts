import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import { planRestore, readBackup, restore } from "./backup";
import { createNote, db, updateNote, type Note } from "./db";
import { noteTypes, type NoteType } from "./noteTypes";
import { isReadable, readableNotes } from "./readable";
import { newLesson, newSchedule, scheduleDoc } from "./schedule";
import { startVault } from "./vault";

beforeEach(async () => {
  await db.notes.clear();
});

let next = 0;
const note = (changes: object = {}): Note => ({
  id: `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
  type: "note",
  title: "Fine",
  content: null,
  color: null,
  pinned: false,
  tags: [],
  createdAt: 1,
  updatedAt: 2,
  deletedAt: null,
  ...changes,
});
const page = (...content: unknown[]) => ({ type: "doc", content });

const broken: [string, object][] = [
  ["a kind from a newer version", { type: "drawing" }],
  ["a kind named like a built-in property", { type: "constructor" }],
  ["no title", { title: undefined }],
  ["no tags", { tags: undefined }],
  ["content that is text", { content: "hello" }],
  ["content with an empty piece", { content: page(null) }],
  ["pieces that are not a list", { content: { type: "doc", content: {} } }],
  ["text that is a number", { content: page({ type: "paragraph", content: [{ type: "text", text: 5 }] }) }],
  ["a website without details", { type: "website", content: page({ type: "website" }) }],
  ["a word without tags", { type: "word", content: page({ type: "word", attrs: { term: "a", meaning: "b" } }) }],
  ["classes that are not a list", { type: "schedule", content: page({ type: "schedule", attrs: { lessons: 3 } }) }],
  ["a class without days", { type: "schedule", content: page({ type: "schedule", attrs: { lessons: [{}] } }) }],
];

test.each(broken)("a neote with %s is left out, and stays saved", async (_, changes) => {
  const bad = note(changes);
  const good = note();
  await db.notes.bulkAdd([bad, good]);
  expect((await readableNotes()).map(({ id }) => id)).toEqual([good.id]);
  expect(await db.notes.count()).toBe(2);
});

test("every kind of neote can be shown, new or filled in", async () => {
  for (const type of Object.keys(noteTypes) as NoteType[])
    expect(isReadable(note({ type }))).toBe(true);
  expect(isReadable(note({ type: "password", content: startVault(["Google"]) }))).toBe(true);
  const lesson = { ...newLesson(480, [1, 3]), subject: "Biology" };
  const schedule = { ...newSchedule("classes", null, null), lessons: [lesson] };
  expect(isReadable(note({ type: "schedule", content: scheduleDoc(schedule) }))).toBe(true);
});

test("a neote is looked at again after it changes", async () => {
  const id = await createNote("note", { content: "damaged" as never });
  expect(await readableNotes()).toHaveLength(0);
  await db.notes.update(id, { content: null });
  await updateNote(id, { pinned: true });
  expect(await readableNotes()).toHaveLength(1);
});

test("a restore brings back the good neotes and counts the damaged ones", async () => {
  const good = note();
  const gaps = { id: note().id, type: "note", createdAt: 1 };
  const file = JSON.stringify({
    app: "neotes",
    format: 1,
    version: "1",
    savedAt: 1,
    notes: [good, gaps, note({ type: "drawing" }), null, note({ content: "x" })],
    vault: null,
  });
  const backup = readBackup(file);
  expect(backup.skipped).toBe(3);
  await restore(await planRestore(backup));
  // Small gaps, such as no title, are filled in.
  expect((await readableNotes()).map(({ title }) => title).sort()).toEqual(["", "Fine"]);
});
