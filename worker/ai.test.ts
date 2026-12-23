import { expect, test } from "vitest";
import { fixLines, tidy, type AiRun } from "./ai";

const answering =
  (text: string): AiRun =>
  async () => ({ response: text });

test("fixed lines come back in their places, empty lines untouched", async () => {
  const run = answering("[1] I went home.\n[3] Bumili ako ng gulay.");
  expect(
    await fixLines(run, ["i goes home", "", "  bumile ako ng gulay"]),
  ).toEqual(["I went home.", "", "  Bumili ako ng gulay."]);
});

test("an answer that skips a line is an error, so it is not counted", async () => {
  await expect(
    fixLines(answering("[1] One."), ["one", "two"]),
  ).rejects.toThrow();
});

test("tidy drops code fences around the Markdown", async () => {
  expect(await tidy(answering("```markdown\n## Plan\n- a\n```"), "x")).toBe(
    "## Plan\n- a",
  );
});
