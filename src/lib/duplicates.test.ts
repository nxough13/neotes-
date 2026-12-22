import { expect, test } from "vitest";
import type { Note } from "./db";
import { duplicateNumbers } from "./duplicates";

const note = (id: string, title: string, createdAt: number, deletedAt: number | null = null) =>
  ({ id, title, createdAt, deletedAt }) as Note;

test("neotes with the same title are numbered in the order they were made", () => {
  const numbers = duplicateNumbers([
    note("b", "Synced passwords", 20),
    note("a", "synced passwords ", 10),
    note("c", "Groceries", 5),
    note("d", "Synced passwords", 30, 99),
    note("e", "", 1),
    note("f", "", 2),
  ]);
  expect([...numbers]).toEqual([
    ["a", 1],
    ["b", 2],
  ]);
});
