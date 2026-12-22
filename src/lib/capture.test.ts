import { expect, test } from "vitest";
import { appendCapture, captureToNote } from "./capture";

const text = (content: { content?: { content?: { text?: string }[] }[] }) =>
  (content.content ?? []).map((line) => line.content?.[0]?.text ?? "");

test("a short first line becomes the title of a quick note", () => {
  const note = captureToNote("Buy milk\nand eggs");
  expect(note.title).toBe("Buy milk");
  expect(text(note.content)).toEqual(["and eggs"]);
  expect(captureToNote("Call mom").title).toBe("Call mom");
});

test("a long thought stays whole in the page", () => {
  const long =
    "Remember to ask the professor whether the exam covers chapter seven or only up to six";
  const note = captureToNote(long);
  expect(note.title).toBe("");
  expect(text(note.content)).toEqual([long]);
});

test("captures pile up as points in one list", () => {
  const first = appendCapture(
    { type: "doc", content: [{ type: "paragraph" }] },
    "Buy milk",
    false,
  );
  const second = appendCapture(first, "Call mom\nabout Sunday", false);
  expect(second.content).toHaveLength(1);
  expect(second.content![0].type).toBe("bulletList");
  expect(
    second.content![0].content!.map((item) => item.content!.length),
  ).toEqual([1, 2]);
});

test("a capture to a to-do list becomes a new to-do after what is there", () => {
  const page = {
    type: "doc",
    content: [{ type: "heading", content: [{ type: "text", text: "Week" }] }],
  };
  const added = appendCapture(page, "Print the essay", true);
  expect(added.content!.map((block) => block.type)).toEqual([
    "heading",
    "taskList",
  ]);
  expect(added.content![1].content![0].attrs).toEqual({ checked: false });
});
