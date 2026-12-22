import { expect, test } from "vitest";
import { captureToNote } from "./capture";

const text = (content: { content?: { content?: { text?: string }[] }[] }) =>
  (content.content ?? []).map((line) => line.content?.[0]?.text ?? "");

test("a short first line becomes the title of a quick note", () => {
  const note = captureToNote("Buy milk\nand eggs");
  expect(note.title).toBe("Buy milk");
  expect(text(note.content)).toEqual(["and eggs"]);
  expect(captureToNote("Call mom").title).toBe("Call mom");
});

test("a long thought stays whole in the page", () => {
  const long = "Remember to ask the professor whether the exam covers chapter seven or only up to six";
  const note = captureToNote(long);
  expect(note.title).toBe("");
  expect(text(note.content)).toEqual([long]);
});
