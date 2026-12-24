import "fake-indexeddb/auto";
import type { JSONContent } from "@tiptap/react";
import { beforeEach, expect, test } from "vitest";
import {
  addDays,
  addMonths,
  dueText,
  monthOf,
  parseDue,
  toDue,
  weekOf,
} from "./dates";
import { createNote, db, updateNote, versionsOf, type Note } from "./db";
import { findTags, noteLines, toText } from "./noteText";
import { addTask, editTask, findTasks, layOut } from "./planner";
import { searchNotes } from "./search";
import { sync, type Remote } from "./sync";
import { findUnopened, markOpened, setMuted } from "./unopened";
import {
  changePin,
  changeSyncedPin,
  createPin,
  eraseVault,
  lockVault,
  makePassword,
  makeSynced,
  syncedPinProblem,
  unlockSynced,
  newAccount,
  seal,
  startVault,
  unlockVault,
  unseal,
  vaultAttrs,
} from "./vault";
import { readLink, toUrl, websitesDoc } from "./websites";

const item = (
  text: string,
  attrs: object = {},
  ...below: JSONContent[]
): JSONContent => ({
  type: "taskItem",
  attrs: { checked: false, ...attrs },
  content: [{ type: "paragraph", content: [{ type: "text", text }] }, ...below],
});
const list = (...content: JSONContent[]): JSONContent => ({
  type: "taskList",
  content,
});
const page = (...content: JSONContent[]): JSONContent => ({
  type: "doc",
  content,
});

const addNote = async (
  type: Note["type"],
  content: JSONContent,
  title = "",
) => {
  const id = await createNote(type, { title });
  await updateNote(id, { content });
  return id;
};
const allNotes = () => db.notes.toArray();

beforeEach(async () => {
  for (const table of db.tables) await table.clear();
  lockVault();
});

test("weeks start on Monday, across months and years", () => {
  expect(weekOf("2027-01-01")).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
  // December 1, 2026 is a Tuesday.
  expect(monthOf("2026-12-22").slice(0, 3)).toEqual([
    null,
    "2026-12-01",
    "2026-12-02",
  ]);
  expect(monthOf("2028-02-10").at(-1)).toBe("2028-02-29");
  expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
});

test("a planned time can be read back", () => {
  expect(parseDue("2026-12-22")).toEqual({ day: "2026-12-22", start: null });
  expect(parseDue("2026-12-22T15:30")).toEqual({
    day: "2026-12-22",
    start: 930,
  });
  expect(toDue("2026-12-22", 545)).toBe("2026-12-22T09:05");
  expect(dueText("2026-12-22", "2026-12-22")).toBe("Today");
});

test("the planner finds planned items everywhere, and open to-dos without a time", async () => {
  await addNote(
    "todo",
    page(
      list(
        item("Fix bike"),
        item("Old", { checked: true }),
        item("Dentist", { due: "2026-12-22T13:00" }),
      ),
    ),
  );
  await addNote(
    "grocery",
    page(list(item("Rice"), item("Soap", { due: "2026-12-22" }))),
  );
  const trashed = await addNote("todo", page(list(item("Gone"))));
  await updateNote(trashed, { deletedAt: 1 });
  const found = findTasks(await allNotes()).map(({ text, day, start }) => [
    text,
    day,
    start,
  ]);
  expect(found).toHaveLength(3);
  expect(found).toEqual(
    expect.arrayContaining([
      ["Fix bike", null, null],
      ["Dentist", "2026-12-22", 780],
      ["Soap", "2026-12-22", null],
    ]),
  );
});

test("the planner changes the right item, also a sub-task", async () => {
  const id = await addNote(
    "todo",
    page(
      list(item("Trip", {}, list(item("Pack"), item("Tickets"))), item("Pay")),
    ),
  );
  const find = async (text: string) =>
    findTasks(await allNotes()).find((task) => task.text === text)!;
  await editTask(await find("Tickets"), {
    due: "2026-12-24T09:00",
    minutes: 30,
  });
  expect(await find("Tickets")).toMatchObject({
    day: "2026-12-24",
    start: 540,
    minutes: 30,
  });

  await editTask(await find("Trip"), { checked: true });
  const { content } = (await db.notes.get(id))!;
  // Ticked items go last, and nothing is lost.
  expect(noteLines(content).map((line) => line.text)).toEqual([
    "Pay",
    "Trip",
    "Pack",
    "Tickets",
  ]);
});

test("the planner leaves a neote alone that changed in between", async () => {
  const id = await addNote("todo", page(list(item("Pay"))));
  const [task] = findTasks(await allNotes());
  await updateNote(id, {
    content: page(list(item("Something else"), item("Pay"))),
  });
  await editTask(task, { checked: true });
  expect(
    noteLines((await db.notes.get(id))!.content).some((line) => line.checked),
  ).toBe(false);
});

test("a done repeating to-do comes back on its next day, and snoozes clear on a new time", async () => {
  await addTask("Water plants", "2020-01-06T08:00", 30, {
    remind: 10,
    repeat: "weekly",
  });
  const find = async () => findTasks(await allNotes())[0];
  await editTask(await find(), { snooze: "2020-01-06T08:30" });
  expect((await find()).snooze).toBe("2020-01-06T08:30");
  await editTask(await find(), { checked: true });
  const after = await find();
  // Still a Monday at 8, after today, not ticked, not snoozed.
  expect(after).toMatchObject({
    checked: false,
    start: 480,
    remind: 10,
    repeat: "weekly",
    snooze: null,
  });
  expect(after.day! > new Date().toISOString().slice(0, 10)).toBe(true);
  expect(new Date(`${after.day}T12:00`).getDay()).toBe(1);
});

test("to-dos made in the planner share one neote", async () => {
  await addTask("Call mom", "2026-12-22T14:00", 30);
  await addTask("Buy rice", "2026-12-23", 60);
  const notes = await allNotes();
  expect(notes.map((note) => note.title)).toEqual(["Planner"]);
  expect(findTasks(notes).map((task) => task.text)).toEqual([
    "Buy rice",
    "Call mom",
  ]);
});

test("things at the same time go next to each other", () => {
  const placed = layOut(
    [
      [0, 60],
      [30, 90],
      [60, 120],
      [200, 210],
    ],
    ([from, to]) => [from, to],
  );
  expect(placed.map(({ lane, lanes }) => [lane, lanes])).toEqual([
    [0, 2],
    [1, 2],
    [0, 2],
    [0, 1],
  ]);
});

test("neotes count as opened when opened or edited, and muted ones stay quiet", async () => {
  const id = await addNote("note", page());
  const later = (await db.notes.get(id))!.updatedAt + 16 * 86_400_000;
  const find = async () =>
    findUnopened(await allNotes(), await db.opened.toArray(), 15, later).map(
      ({ days }) => days,
    );
  expect(await find()).toEqual([16]);
  await db.opened.put({ id, at: later - 86_400_000 });
  expect(await find()).toEqual([]);
  await db.opened.clear();
  await setMuted([id], true);
  await markOpened([id]);
  expect(await db.opened.get(id)).toMatchObject({ muted: true });
  await db.opened.update(id, { at: 0 });
  expect(await find()).toEqual([]);
});

test("saved passwords cannot be read without the PIN", async () => {
  await createPin("482913");
  const accounts = [
    { ...newAccount("Netflix"), username: "neo", password: "hunter2hunter2" },
  ];
  const content = await seal(accounts);
  const id = await createNote("password", {
    content: startVault(["Netflix"]),
    deviceOnly: true,
  });
  await updateNote(id, { content });

  const stored = JSON.stringify([
    await allNotes(),
    await db.vault.toArray(),
    await db.noteVersions.toArray(),
  ]);
  for (const secret of ["hunter2", 'neo"', "482913"])
    expect(stored).not.toContain(secret);
  expect(vaultAttrs(content)).toMatchObject({ brands: ["netflix"], count: 1 });

  lockVault();
  await expect(unseal(content)).rejects.toThrow();
  await expect(seal(accounts)).rejects.toThrow();
  expect(await unlockVault("482914")).toBe(false);
  await expect(unseal(content)).rejects.toThrow();
  expect(await unlockVault("482913")).toBe(true);
  expect(await unseal(content)).toEqual(accounts);
});

test("a new PIN opens the same passwords, and the old one stops working", async () => {
  await createPin("first-pin");
  const content = await seal([newAccount("Google")]);
  expect(await changePin("wrong-pin", "second-pin")).toBe(false);
  expect(await changePin("first-pin", "second-pin")).toBe(true);
  lockVault();
  expect(await unlockVault("first-pin")).toBe(false);
  expect(await unlockVault("second-pin")).toBe(true);
  expect(await unseal(content)).toHaveLength(1);
  await expect(createPin("third-pin")).rejects.toThrow();
});

test("starting over erases the passwords and their history", async () => {
  await createPin("first-pin");
  const id = await createNote("password", { content: startVault([]) });
  await updateNote(id, { content: await seal([newAccount("Google")]) });
  await db.noteVersions.add({
    id: "v",
    noteId: id,
    type: "password",
    title: "",
    content: null,
    savedAt: 1,
  });
  const other = await addNote("note", page());
  await eraseVault();
  expect(vaultAttrs((await db.notes.get(id))!.content)).toEqual({
    brands: [],
    count: 0,
    names: [],
  });
  expect(await versionsOf(id)).toEqual([]);
  expect(await db.vault.count()).toBe(0);
  expect(await db.notes.get(other)).toBeDefined();
});

test("synced passwords go online only scrambled, and their PIN opens them anywhere", async () => {
  const accounts = [
    {
      ...newAccount("Netflix"),
      username: "neo@example.com",
      password: "hunter2hunter2",
    },
  ];
  const content = await makeSynced(accounts, "laptop42pin");
  const text = JSON.stringify(content);
  for (const secret of [
    "hunter2",
    "neo@example",
    "Netflix",
    "netflix",
    "laptop42pin",
  ])
    expect(text).not.toContain(secret);
  expect(await unseal(content)).toEqual(accounts);

  // Another device has only the neote, not this one's memory.
  lockVault();
  await expect(unseal(content)).rejects.toThrow();
  expect(await unlockSynced(content, "laptop42pix")).toBe(false);
  expect(await unlockSynced(content, "laptop42pin")).toBe(true);
  const edited = await seal([...accounts, newAccount("Google")], content);
  expect(await unseal(edited)).toHaveLength(2);

  // A new PIN replaces the old one everywhere, and the passwords stay.
  expect(await changeSyncedPin(edited, "nope", "phone77pin")).toBeNull();
  const moved = (await changeSyncedPin(edited, "laptop42pin", "phone77pin"))!;
  lockVault();
  expect(await unlockSynced(moved, "laptop42pin")).toBe(false);
  expect(await unlockSynced(moved, "phone77pin")).toBe(true);
  expect(await unseal(moved)).toHaveLength(2);
});

test("a PIN for synced passwords is long, with letters and numbers", () => {
  expect(syncedPinProblem("1234567", "1234567")).not.toBeNull();
  expect(syncedPinProblem("12345678", "12345678")).not.toBeNull();
  expect(syncedPinProblem("abcdefgh", "abcdefgh")).not.toBeNull();
  expect(syncedPinProblem("abcd1234", "abcd1235")).not.toBeNull();
  expect(syncedPinProblem("abcd1234", "abcd1234")).toBeNull();
});

test("made passwords are long and different", () => {
  const made = Array.from({ length: 50 }, () => makePassword());
  expect(new Set(made).size).toBe(50);
  expect(made.every((password) => password.length === 18)).toBe(true);
});

test("neotes for this device only are never sent online", async () => {
  await createNote("password", {
    content: startVault(["Google"]),
    deviceOnly: true,
  });
  await updateNote((await allNotes())[0].id, { title: "Mine" });
  const shared = await addNote("note", page(), "Shared");
  const sent: string[] = [];
  const remote: Remote = {
    changesAfter: async () => [],
    save: async (id) => {
      sent.push(id);
      return { saved: true, rev: sent.length, data: null };
    },
  };
  await sync(remote, "me");
  expect(sent).toEqual([shared]);
});

test("a pasted line becomes a link, a note and tags", () => {
  expect(readLink("https://coolors.co/ color palettes #Tools")).toMatchObject({
    url: "https://coolors.co/",
    title: "coolors.co",
    note: "color palettes",
    tags: ["tools"],
  });
  expect(readLink("#games www.example.com/map?a=1#top")).toMatchObject({
    url: "https://www.example.com/map?a=1#top",
    title: "example.com",
    tags: ["games"],
  });
  expect(readLink("just some words")).toBeNull();
});

test("only web addresses are links", () => {
  expect(toUrl("localhost:3000/a")).toBe("https://localhost:3000/a");
  for (const bad of [
    "javascript:alert(1)",
    "file:///C:/a.exe",
    "hello",
    "a..b",
    "https://user@evil.com",
  ]) {
    expect(toUrl(bad), bad).toBeNull();
  }
});

test("links can be found, tagged and exported", async () => {
  const content = websitesDoc([
    {
      id: "1",
      url: "https://a.com/",
      title: "Issue #broken [a]",
      note: "for later",
      tags: ["coding"],
      readLater: true,
      icon: null,
    },
  ]);
  expect(findTags("Links #saved", content)).toEqual(["coding", "saved"]);
  expect(toText(content, "md")).toBe(
    "- [Issue #broken \\[a\\]](<https://a.com/>): for later #coding",
  );
  expect(toText(content, "txt")).toBe(
    "Issue #broken [a]\nhttps://a.com/\nfor later #coding",
  );
  await addNote("website", content);
  expect(searchNotes(await allNotes(), "#coding later")).toHaveLength(1);
});

test("starting over leaves synced passwords alone, with their own PIN", async () => {
  await createPin("first-pin");
  const old = await seal([newAccount("Google")]);
  const synced = await makeSynced([newAccount("Netflix")], "laptop42pin");
  const id = await createNote("password", { content: synced });
  for (const [key, content] of [
    ["before", old],
    ["after", synced],
  ] as const)
    await db.noteVersions.add({
      id: key,
      noteId: id,
      type: "password",
      title: "",
      content,
      savedAt: 1,
    });
  const before = await db.notes.get(id);
  await eraseVault();
  expect(await db.notes.get(id)).toEqual(before);
  // Only the copy the lost PIN opened is gone.
  expect((await versionsOf(id)).map((version) => version.id)).toEqual([
    "after",
  ]);
  expect(await unlockSynced(synced, "laptop42pin")).toBe(true);
  expect(await unseal(synced)).toMatchObject([{ name: "Netflix" }]);
});

test("a neote filled in before it was made is kept, and an empty one is not", async () => {
  const { discardIfUntouched } = await import("./db");
  const kept = [await createNote("schedule"), await createNote("password")];
  const empty = await createNote("note");
  for (const id of [...kept, empty]) await discardIfUntouched(id);
  expect((await allNotes()).map((note) => note.id).sort()).toEqual(kept.sort());
});
