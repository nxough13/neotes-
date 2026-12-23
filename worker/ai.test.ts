import { expect, test } from "vitest";
import { findCards, fixLines, sortLines, tidy, type Ask } from "./ai";

const answering =
  (text: string): Ask =>
  async () =>
    text;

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

test("flashcards are only what is in the notes word for word", async () => {
  const lines = [
    "Osmosis",
    "movement of water across a membrane",
    "Mitochondria: powerhouse of the cell",
  ];
  const cards = await findCards(
    answering(
      "Osmosis => movement of water across a membrane\n[3] Mitochondria => [3] power plant of the cell\nIntro => Intro text",
    ),
    lines,
  );
  expect(cards).toEqual([
    {
      termLine: 0,
      term: "Osmosis",
      meaningLine: 1,
      meaning: "movement of water across a membrane",
    },
  ]);
});

test("sorting gives a place for each line, or a new Note", async () => {
  expect(
    await sortLines(
      answering("[1] => 2\n[2] => 0"),
      ["pay bills", "random idea", "left out"],
      ["Groceries", "Bills"],
    ),
  ).toEqual([1, -1, null]);
});
