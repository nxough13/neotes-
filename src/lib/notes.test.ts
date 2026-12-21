import "fake-indexeddb/auto";
import { beforeEach, expect, test, vi } from "vitest";
import { saveNow, saveSoon } from "./autosave";
import { createNote, db, discardIfUntouched, updateNote } from "./db";
import { countWords, noteLines } from "./noteText";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

beforeEach(async () => {
  await saveNow();
  await db.notes.clear();
});

test("typing is saved by itself after a pause", async () => {
  const id = await createNote("note");
  saveSoon(id, { title: "Shop" });
  saveSoon(id, { content: doc("milk") });
  expect((await db.notes.get(id))?.title).toBe("");
  await vi.waitFor(async () => expect((await db.notes.get(id))?.title).toBe("Shop"), 2000);
  expect((await db.notes.get(id))?.content).toEqual(doc("milk"));
});

test("a change that fails to save is kept and saved on the next try", async () => {
  const id = await createNote("note");
  const update = vi.spyOn(db.notes, "update").mockRejectedValueOnce(new Error("disk full"));
  vi.spyOn(console, "error").mockImplementationOnce(() => {});
  saveSoon(id, { title: "Keep me" });
  await saveNow();
  expect((await db.notes.get(id))?.title).toBe("");
  await saveNow();
  expect((await db.notes.get(id))?.title).toBe("Keep me");
  update.mockRestore();
});

test("typing without a pause is still saved", async () => {
  const id = await createNote("note");
  const start = Date.now();
  while (Date.now() - start < 2600) {
    saveSoon(id, { title: `typing ${Date.now() - start}` });
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect((await db.notes.get(id))?.title).toMatch(/^typing/);
});

test("only a never-changed note is discarded", async () => {
  const untouched = await createNote("note");
  const cleared = await createNote("note");
  await db.notes.update(cleared, { createdAt: 1 });
  await updateNote(cleared, { title: "" });
  await discardIfUntouched(untouched);
  await discardIfUntouched(cleared);
  expect(await db.notes.toCollection().primaryKeys()).toEqual([cleared]);
});

test("lines and words are read from formatted notes and checklists", () => {
  const item = (text: string, checked: boolean, ...more: object[]) => ({
    type: "taskItem",
    attrs: { checked },
    content: [...doc(text).content, ...more],
  });
  const content = {
    type: "doc",
    content: [
      ...doc("Buy today").content,
      { type: "paragraph" },
      { type: "taskList", content: [item("eggs", true, { type: "taskList", content: [item("brown", false)] })] },
    ],
  };
  expect(noteLines(content)).toEqual([
    { text: "Buy today" },
    { text: "eggs", checked: true },
    { text: "brown", checked: false },
  ]);
  expect(countWords(content)).toBe(4);
  expect(noteLines(null)).toEqual([]);
});
