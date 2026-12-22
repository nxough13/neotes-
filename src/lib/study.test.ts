import { expect, test } from "vitest";
import type { Note } from "./db";
import { answerCard, canQuiz, cardsOf, makeQuestion, startRound, type Card } from "./study";
import { fromFreeDictionary, fromWiktionary, plainText, wordsDoc, newWord } from "./words";

const page = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});
const reviewer = (content: object) => ({ id: "r1", type: "reviewer", title: "Bio", content }) as unknown as Note;

const cards: Card[] = [
  { term: "Mitochondria", answer: "powerhouse of the cell" },
  { term: "Ribosome", answer: "makes proteins" },
  { term: "Nucleus", answer: "holds the cell's DNA" },
  { term: "Chloroplast", answer: "does photosynthesis" },
  { term: "Cell wall", answer: "gives plant cells shape" },
];

test("reviewer lines and saved words become cards", () => {
  const note = reviewer(page("Mitochondria :: powerhouse of the cell", "just a note", "Ribosome :: makes proteins", "ribosome :: again"));
  expect(cardsOf(note).map((card) => card.term)).toEqual(["Mitochondria", "Ribosome"]);
  const words = [
    { ...newWord("kilig", { lang: "Tagalog", phonetic: "", part: "noun", meaning: "Giddy feeling", example: "" }) },
    { ...newWord("tampo", { lang: "Tagalog", phonetic: "", part: "noun", meaning: "Sulking", example: "" }), learned: true },
    newWord("later", null),
  ];
  const list = { id: "w1", type: "word", title: "Words", content: wordsDoc(words) } as unknown as Note;
  expect(cardsOf(list)).toEqual([{ term: "kilig", answer: "Giddy feeling" }]);
  expect(cardsOf(list, { includeLearned: true })).toHaveLength(2);
});

test("a quiz question has the right answer and three others from the cards", () => {
  for (let run = 0; run < 20; run++) {
    const question = makeQuestion(cards[1], cards);
    expect(question.choices).toHaveLength(4);
    expect(new Set(question.choices).size).toBe(4);
    expect(question.choices[question.right]).toBe("makes proteins");
  }
  expect(makeQuestion(cards[0], cards.slice(0, 2)).choices).toHaveLength(2);
  expect(canQuiz(cards.slice(0, 1))).toBe(false);
  expect(canQuiz(cards.slice(0, 2))).toBe(true);
});

test("Again cards come back at the end of the round", () => {
  let round = startRound(cards.slice(0, 3), () => 0.99);
  const first = round.queue[0];
  round = answerCard(round, false);
  expect(round.queue.at(-1)).toBe(first);
  expect(round).toMatchObject({ done: 0, again: 1 });
  round = answerCard(answerCard(answerCard(round, true), true), true);
  expect(round).toMatchObject({ done: 3, queue: [] });
});

test("dictionary answers become meanings", () => {
  expect(
    fromFreeDictionary([
      {
        phonetic: "/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/",
        meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "finding good things by chance", example: "pure serendipity" }] }],
      },
    ]),
  ).toEqual({ lang: "English", phonetic: "/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/", part: "noun", meaning: "Finding good things by chance", example: "pure serendipity" });
  const tagalog = fromWiktionary({
    en: [{ language: "English", partOfSpeech: "Adjective", definitions: [{ definition: "excited" }] }],
    tl: [
      {
        language: "Tagalog",
        partOfSpeech: "Noun",
        definitions: [
          {
            definition:
              '<a rel="mw:WikiLink" href="/wiki/sulking">sulking</a>; <a href="/wiki/ill">ill</a> humor &amp; pouting <span class="mw-empty-elt"><link rel="x"></span>',
            examples: ["<i>Nagtatampo</i> siya."],
          },
        ],
      },
    ],
  });
  expect(tagalog).toEqual({ lang: "Tagalog", phonetic: "", part: "noun", meaning: "Sulking; ill humor & pouting", example: "Nagtatampo siya." });
  expect(fromWiktionary({ en: [{ language: "English", definitions: [{ definition: "x" }] }] })).toBeNull();
  expect(plainText("a&#39;b  <b>c</b>")).toBe("a'b c");
});
