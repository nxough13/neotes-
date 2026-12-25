import { afterEach, expect, test } from "vitest";
import {
  dropDraft,
  hasDraft,
  keepDraft,
  pageOf,
  placeDraft,
  takeDraft,
} from "./draft";

afterEach(dropDraft);

test("what is typed while the neote is being made is kept, and handed over once", () => {
  keepDraft("H");
  placeDraft("a");
  keepDraft("Hello");
  expect(takeDraft("b")).toBeNull();
  expect(hasDraft("a")).toBe(true);
  expect(takeDraft("a")).toBe("Hello");
  expect(takeDraft("a")).toBeNull();
});

test("every pasted line becomes a line of the neote", () => {
  expect(pageOf("one\r\n\ntwo").content).toEqual([
    { type: "paragraph", content: [{ type: "text", text: "one" }] },
    { type: "paragraph" },
    { type: "paragraph", content: [{ type: "text", text: "two" }] },
  ]);
});
