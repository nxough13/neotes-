import type { JSONContent } from "@tiptap/react";
import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import { appendCapture } from "./capture";
import { gatherCaptures, linesOf, saveCapture } from "./captureTo";
import { createNote, db, QUICK_ID, updateNote } from "./db";

beforeEach(async () => {
  await db.notes.clear();
  await db.noteVersions.clear();
});

const listOf = (...lines: string[]) =>
  lines.reduce<JSONContent | null>(
    (content, line) => appendCapture(content, line, false),
    null,
  );

test("captures go to the one built-in page", async () => {
  await saveCapture("Buy milk", "quick");
  await saveCapture("Call mom", "quick");
  const page = await db.notes.get(QUICK_ID);
  expect(linesOf(page!.content)).toEqual(["Buy milk", "Call mom"]);
  expect(await db.notes.count()).toBe(1);
});

test("old Quick capture neotes, archived too, move into the page once", async () => {
  await saveCapture("Buy milk", "quick");
  const old = await createNote("note", { title: "Quick capture" });
  await updateNote(old, {
    content: listOf("Buy milk", "Pay rent"),
    archivedAt: 1,
  });
  const clash = await createNote("note", { title: "Quick capture" });
  await updateNote(clash, {
    content: listOf("Fix bike"),
    conflictOf: QUICK_ID,
  });
  await gatherCaptures();
  await gatherCaptures();
  expect(linesOf((await db.notes.get(QUICK_ID))!.content)).toEqual([
    "Buy milk",
    "Pay rent",
    "Fix bike",
  ]);
  expect((await db.notes.get(old))!.deletedAt).toBeTruthy();
  expect(await db.notes.get(clash)).toBeUndefined();
});

test("the page 1.9.0 kept moves to its new id whole, marks and all", async () => {
  const { OLD_QUICK_ID } = await import("./db");
  await createNote("note", { id: OLD_QUICK_ID, title: "Quick capture" });
  const content = listOf("Buy milk", "Pay rent");
  await updateNote(OLD_QUICK_ID, { content });
  await gatherCaptures();
  expect(await db.notes.get(OLD_QUICK_ID)).toBeUndefined();
  expect((await db.notes.get(QUICK_ID))!.content).toEqual(content);
  expect(await db.notes.count()).toBe(1);
});
