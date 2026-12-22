import "fake-indexeddb/auto";
import { beforeEach, expect, test, vi } from "vitest";
import { saveNow, saveSoon } from "./autosave";
import {
  createNote,
  db,
  discardIfUntouched,
  removeExpired,
  snapshot,
  updateNote,
  versionsOf,
  type Note,
} from "./db";
import { getSchema } from "@tiptap/core";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { doneLast, moveItem } from "../editor/checklist";
import { extensionsFor } from "../editor/extensions";
import { nextSection } from "../editor/sectionTab";
import { toChecklist, toPlain } from "./convert";
import { examCountdown } from "./dates";
import {
  countPairs,
  countTasks,
  countWords,
  noteLines,
  toText,
} from "./noteText";
import { searchNotes, sorts } from "./search";
import { templates } from "./templates";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

beforeEach(async () => {
  await saveNow();
  await db.notes.clear();
  await db.noteVersions.clear();
});

test("typing is saved by itself after a pause", async () => {
  const id = await createNote("note");
  saveSoon(id, { title: "Shop" });
  saveSoon(id, { content: doc("milk") });
  expect((await db.notes.get(id))?.title).toBe("");
  await vi.waitFor(
    async () => expect((await db.notes.get(id))?.title).toBe("Shop"),
    2000,
  );
  expect((await db.notes.get(id))?.content).toEqual(doc("milk"));
});

test("a change that fails to save is kept and saved on the next try", async () => {
  const id = await createNote("note");
  const put = vi
    .spyOn(db.notes, "put")
    .mockRejectedValueOnce(new Error("disk full"));
  vi.spyOn(console, "error").mockImplementationOnce(() => {});
  saveSoon(id, { title: "Keep me" });
  await saveNow();
  expect((await db.notes.get(id))?.title).toBe("");
  await saveNow();
  expect((await db.notes.get(id))?.title).toBe("Keep me");
  put.mockRestore();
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
      {
        type: "taskList",
        content: [
          item("eggs", true, {
            type: "taskList",
            content: [item("brown", false)],
          }),
        ],
      },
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

const task = (text: string, checked = false, attrs = {}) => ({
  type: "taskItem",
  attrs: { checked, ...attrs },
  content: doc(text).content,
});
const list = (...content: object[]) => ({
  type: "doc",
  content: [{ type: "taskList", content }],
});
const stateOf = (content: object) =>
  EditorState.create({
    doc: getSchema(extensionsFor("todo")).nodeFromJSON(content),
  });
const texts = (state: EditorState) =>
  noteLines(state.doc.toJSON()).map((line) => line.text);

test("ticked items move below the others and the cursor stays in its item", () => {
  let state = stateOf(
    list(task("a", true), task("bcd"), task("e", true), task("f")),
  );
  let inB = 0;
  state.doc.descendants((node, pos) => {
    if (node.text === "bcd") inB = pos + 1;
  });
  state = state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, inB)),
  );
  state = state.apply(doneLast(state)!);
  expect(texts(state)).toEqual(["bcd", "f", "a", "e"]);
  expect(state.selection.$from.parent.textContent).toBe("bcd");
  expect(state.selection.$from.parentOffset).toBe(1);
  expect(doneLast(state)).toBeNull();
});

test("sub-tasks are sorted inside their own parent", () => {
  const parent = {
    ...task("parent"),
    content: [
      ...doc("parent").content,
      list(task("x", true), task("y")).content[0],
    ],
  };
  const state = stateOf(list(task("top", true), parent));
  expect(texts(state.apply(doneLast(state)!))).toEqual([
    "parent",
    "y",
    "x",
    "top",
  ]);
});

test("an item can be moved up and down", () => {
  const state = stateOf(list(task("a"), task("b"), task("c")));
  expect(texts(state.apply(moveItem(state, 0, 0, 2)))).toEqual(["b", "c", "a"]);
  expect(texts(state.apply(moveItem(state, 0, 2, 0)))).toEqual(["c", "a", "b"]);
});

test("a note turned into a checklist and back keeps its lines and ticks", () => {
  const start = list(task("milk", true), task("eggs"));
  const plain = toPlain(start);
  expect(noteLines(plain)).toEqual([{ text: "milk" }, { text: "eggs" }]);
  expect(noteLines(toChecklist(plain))).toEqual(noteLines(start));
  expect(() => stateOf(toChecklist(null)).doc.check()).not.toThrow();
});

test("counts and copied text", () => {
  const groceries = list(task("eggs", true, { quantity: "12" }), task("rice"));
  expect(countTasks(groceries)).toEqual({ total: 2, done: 1 });
  expect(toText(groceries)).toBe("- [x] eggs (12)\n- [ ] rice");
  expect(countPairs(doc("cell :: basic unit of life"))).toBe(1);
  expect(countPairs(doc("std::vector"))).toBe(0);
  const structured = structuredClone(templates.prompt[1].content!);
  structured.content![3] = doc("Write a poem").content[0];
  expect(toText(structured)).toBe("## Task\nWrite a poem");
});

test("every template is a valid note", () => {
  for (const { content } of Object.values(templates).flat()) {
    if (content) expect(() => stateOf(content).doc.check()).not.toThrow();
  }
});

test("exam countdown counts calendar days", () => {
  const late = new Date(2026, 11, 21, 23, 30);
  expect(examCountdown("2026-12-21", late)).toBe("Today");
  expect(examCountdown("2026-12-22", late)).toBe("Tomorrow");
  expect(examCountdown("2027-01-02", late)).toBe("In 12 days");
  expect(examCountdown("2026-12-20", late)).toBe("Done");
});

test("Tab goes through the lines under each heading, never the headings", () => {
  let state = stateOf(templates.prompt[1].content!);
  const visit = (direction: 1 | -1) => {
    const visited: string[] = [];
    for (
      let to = nextSection(state, direction);
      to !== null;
      to = nextSection(state, direction)
    ) {
      state = state.apply(
        state.tr.setSelection(TextSelection.create(state.doc, to)),
      );
      const { $from } = state.selection;
      visited.push(
        `${$from.parent.type.name} under ${state.doc.child($from.index(0) - 1).textContent}`,
      );
    }
    return visited;
  };
  const line = (name: string) => `paragraph under ${name}`;
  // Starts inside the "Role" heading.
  state = state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, 1)),
  );
  expect(visit(1)).toEqual(["Role", "Task", "Context", "Format"].map(line));
  expect(visit(-1)).toEqual(["Context", "Task", "Role"].map(line));
});

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

test("history keeps a copy about every 10 minutes, and one before big changes", async () => {
  const clock = vi.spyOn(Date, "now");
  const edit = async (minute: number, title: string) => {
    clock.mockReturnValue(1000 * DAY + minute * MINUTE);
    await updateNote(id, { title });
  };
  clock.mockReturnValue(1000 * DAY);
  const id = await createNote("note");
  await edit(1, "one");
  await edit(2, "two");
  await edit(5, "five");
  await edit(20, "twenty");
  await edit(21, "twenty-one");
  const titles = async () =>
    (await versionsOf(id)).map((version) => version.title);
  expect(await titles()).toEqual(["twenty", "one"]);
  await snapshot(id);
  await snapshot(id);
  expect(await titles()).toEqual(["twenty-one", "twenty", "one"]);
  clock.mockRestore();
});

test("Trash and history older than 30 days are removed, and nothing else", async () => {
  const now = Date.now();
  const [kept, recent, old] = [
    await createNote("note"),
    await createNote("note"),
    await createNote("note"),
  ];
  const version = (noteId: string, age: number) => ({
    id: `${noteId}-${age}`,
    noteId,
    type: "note" as const,
    title: "",
    content: null,
    savedAt: now - age * DAY,
  });
  await db.noteVersions.bulkAdd([
    version(kept, 31),
    version(kept, 29),
    version(old, 1),
  ]);
  await db.notes.update(kept, { updatedAt: now - 400 * DAY });
  await db.notes.update(recent, { deletedAt: now - 29 * DAY });
  await db.notes.update(old, { deletedAt: now - 31 * DAY });
  await removeExpired(now);
  expect((await db.notes.toCollection().primaryKeys()).sort()).toEqual(
    [kept, recent].sort(),
  );
  expect(await db.noteVersions.toCollection().primaryKeys()).toEqual([
    `${kept}-29`,
  ]);
});

test("tags are read from the title and text", async () => {
  const id = await createNote("note");
  await updateNote(id, {
    title: "Plan #School",
    content: doc("#math #1 page#top #school #año-2"),
  });
  expect((await db.notes.get(id))?.tags).toEqual(["año-2", "math", "school"]);
  await updateNote(id, { title: "Plan" });
  expect((await db.notes.get(id))?.tags).toEqual(["año-2", "math", "school"]);
  await updateNote(id, { content: doc("nothing") });
  expect((await db.notes.get(id))?.tags).toEqual([]);
});

test("search needs every word, skips the Trash and puts titles first", async () => {
  const add = async (
    title: string,
    text: string,
    updatedAt: number,
    more: Partial<Note> = {},
  ) => {
    const id = await createNote("note", { title, content: doc(text) });
    await db.notes.update(id, { updatedAt, ...more });
  };
  await add("Groceries", "buy Milk and eggs", 3);
  await add("Milk prices", "cheap", 1);
  await add("Old milk", "gone", 2, { deletedAt: 5 });
  const notes = await db.notes.toArray();
  const found = (query: string) =>
    searchNotes(notes, query).map(({ note }) => note.title);
  expect(found("milk")).toEqual(["Milk prices", "Groceries"]);
  expect(found("EGGS milk")).toEqual(["Groceries"]);
  expect(found("milk bread")).toEqual([]);
  expect(found("  ")).toEqual([]);
  expect(searchNotes(notes, "eggs")[0].line).toBe("buy Milk and eggs");
  expect([...notes].sort(sorts.title.compare)[0].title).toBe("Groceries");
  expect([...notes].sort(sorts.edited.compare)[0].title).toBe("Groceries");
});

test("exported text and Markdown", () => {
  const content = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Plan" }],
      },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Very " },
          { type: "text", text: "big ", marks: [{ type: "bold" }] },
          { type: "text", text: "2*3" },
        ],
      },
      ...doc("Next").content,
      {
        type: "taskList",
        content: [task("eggs", true, { quantity: "12" }), task("rice")],
      },
      ...doc("End").content,
    ],
  };
  expect(toText(content, "txt")).toBe(
    "Plan\nVery big 2*3\nNext\n[x] eggs (12)\n[ ] rice\nEnd",
  );
  expect(toText(content, "md")).toBe(
    "## Plan\nVery **big** 2\\*3\n\nNext\n\n- [x] eggs (12)\n- [ ] rice\n\nEnd",
  );
});
