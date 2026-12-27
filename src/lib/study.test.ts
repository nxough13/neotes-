import { expect, test } from "vitest";
import type { Note } from "./db";
import {
  answerCard,
  canQuiz,
  cardsOf,
  makeQuestion,
  startRound,
  suggestCard,
  type Card,
} from "./study";
import {
  englishMeaning,
  fromWiktionary,
  plainText,
  wordsDoc,
  newWord,
} from "./words";

const page = (...lines: string[]) => ({
  type: "doc",
  content: lines.map((text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});
const reviewer = (content: object) =>
  ({ id: "r1", type: "reviewer", title: "Bio", content }) as unknown as Note;

const cards: Card[] = [
  { term: "Mitochondria", answers: ["powerhouse of the cell"] },
  { term: "Ribosome", answers: ["makes proteins"] },
  { term: "Nucleus", answers: ["holds the cell's DNA"] },
  { term: "Chloroplast", answers: ["does photosynthesis"] },
  { term: "Cell wall", answers: ["gives plant cells shape"] },
];

test("reviewer lines and saved words become cards", () => {
  const note = reviewer(
    page(
      "Mitochondria :: powerhouse of the cell",
      "just a note",
      "Ribosome :: makes proteins",
      "ribosome :: again",
    ),
  );
  expect(cardsOf(note).map((card) => card.term)).toEqual([
    "Mitochondria",
    "Ribosome",
  ]);
  const words = [
    {
      ...newWord("kilig", {
        lang: "Tagalog",
        phonetic: "",
        part: "noun",
        meaning: "Giddy feeling",
        example: "",
      }),
    },
    {
      ...newWord("tampo", {
        lang: "Tagalog",
        phonetic: "",
        part: "noun",
        meaning: "Sulking",
        example: "",
      }),
      learned: true,
    },
    newWord("later", null),
  ];
  const list = {
    id: "w1",
    type: "word",
    title: "Words",
    content: wordsDoc(words),
  } as unknown as Note;
  expect(cardsOf(list)).toEqual([
    { term: "kilig", answers: ["Giddy feeling"] },
  ]);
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
    englishMeaning("serendipity", [
      {
        phonetic: "/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/",
        meanings: [
          {
            partOfSpeech: "noun",
            definitions: [
              {
                definition: "finding good things by chance",
                example: "pure serendipity",
              },
            ],
          },
        ],
      },
    ]),
  ).toEqual({
    lang: "English",
    phonetic: "/ˌsɛ.ɹən.ˈdɪ.pɪ.ti/",
    part: "noun",
    meaning: "Finding good things by chance",
    example: "pure serendipity",
    senses: [],
    choices: [
      {
        part: "noun",
        meaning: "Finding good things by chance",
        example: "pure serendipity",
      },
    ],
    synonyms: [],
    antonyms: [],
  });
  const tagalog = fromWiktionary({
    en: [
      {
        language: "English",
        partOfSpeech: "Adjective",
        definitions: [{ definition: "excited" }],
      },
    ],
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
  expect(tagalog).toEqual({
    lang: "Tagalog",
    phonetic: "",
    part: "noun",
    meaning: "Sulking; ill humor & pouting",
    example: "Nagtatampo siya.",
    senses: [],
    choices: [
      {
        part: "noun",
        meaning: "Sulking; ill humor & pouting",
        example: "Nagtatampo siya.",
      },
    ],
    synonyms: [],
    antonyms: [],
  });
  expect(
    fromWiktionary({
      en: [{ language: "English", definitions: [{ definition: "x" }] }],
    }),
  ).toBeNull();
  expect(plainText("a&#39;b  <b>c</b>")).toBe("a'b c");
});

const text = (value: string, ...marks: object[]) => ({
  type: "text",
  text: value,
  marks,
});
const term = (card: string) => ({ type: "studyTerm", attrs: { card } });
const meaning = (card: string, part: string) => ({
  type: "studyMeaning",
  attrs: { card, part },
});
const para = (...content: object[]) => ({ type: "paragraph", content });

test("highlighted words and meanings become cards with every meaning", () => {
  const content = {
    type: "doc",
    content: [
      para(
        text("Photo", term("p")),
        text("synthesis", term("p"), { type: "bold" }),
        text(" is "),
        text("how plants make food", meaning("p", "1")),
        text("."),
      ),
      para(
        text("It also "),
        text("turns light into energy", meaning("p", "2")),
      ),
      para(
        text("Osmosis", term("o")),
        text(" - "),
        text("water moving", meaning("o", "a")),
      ),
      para(text("through a membrane", meaning("o", "a"))),
      para(text("Photosynthesis", term("p")), text(" again, copied")),
      para(text("Enzyme", term("e")), text(" has no meaning yet")),
      para(text("Mitosis :: cell division")),
      para(text("osmosis :: water moving")),
    ],
  };
  expect(cardsOf(reviewer(content))).toEqual([
    {
      term: "Photosynthesis",
      answers: ["how plants make food", "turns light into energy"],
    },
    {
      term: "Osmosis",
      answers: ["water moving through a membrane", "water moving"],
    },
    { term: "Mitosis", answers: ["cell division"] },
  ]);
});

test("a quiz never offers another meaning of the same word as a wrong choice", () => {
  const many: Card[] = [
    {
      term: "Photosynthesis",
      answers: ["how plants make food", "turns light into energy"],
    },
    { term: "Osmosis", answers: ["water moving through a membrane"] },
  ];
  for (let run = 0; run < 20; run++) {
    const question = makeQuestion(many[0], many);
    expect(question.choices).toHaveLength(2);
    expect(
      question.choices.filter((choice) => many[0].answers.includes(choice)),
    ).toHaveLength(1);
  }
  expect(canQuiz([many[0]])).toBe(false);
  expect(canQuiz(many)).toBe(true);
});

test("lines that look like a word and its meaning are suggested", () => {
  const pick = (line: string) => {
    const found = suggestCard(line);
    return (
      found && [
        line.slice(found.termFrom, found.termTo),
        line.slice(found.meaningFrom, found.meaningTo),
      ]
    );
  };
  expect(pick("Photosynthesis - how plants make food")).toEqual([
    "Photosynthesis",
    "how plants make food",
  ]);
  expect(pick("Photosynthesis is how plants make food.")).toEqual([
    "Photosynthesis",
    "how plants make food",
  ]);
  expect(pick("  Cell wall: gives plant cells their shape;")).toEqual([
    "Cell wall",
    "gives plant cells their shape",
  ]);
  expect(pick("Mitochondria — powerhouse of the cell")).toEqual([
    "Mitochondria",
    "powerhouse of the cell",
  ]);
  expect(pick("The teacher said that the exam is on Friday")).toBeNull();
  expect(pick("Mitosis :: cell division")).toBeNull();
  expect(pick("Meeting at 10:30 tomorrow")).toBeNull();
  expect(pick("Just a normal sentence.")).toBeNull();
});

test("an empty reviewer has no cards", () => {
  expect(cardsOf(reviewer(null as unknown as object))).toEqual([]);
});

test("the common meaning comes first, with a second meaning and real synonyms and antonyms", () => {
  // What the Free Dictionary and Datamuse answer for "surreal", cut short.
  const free = [
    {
      phonetic: "/səˈɹiːl/",
      meanings: [
        {
          partOfSpeech: "noun",
          definitions: [{ definition: "Surreal number" }],
        },
        {
          partOfSpeech: "adjective",
          definitions: [
            {
              definition: "Resembling a dream: fantastic and incongruous",
              example: "a surreal landscape",
            },
          ],
        },
      ],
    },
  ];
  const muse = {
    word: "surreal",
    tags: ["adj", "n"],
    defs: [
      "adj\tResembling a dream: fantastic and incongruous. ",
      "n\t(mathematics) surreal number ",
    ],
  };
  const word = englishMeaning("surreal", free, muse, [
    { word: "dreamlike", tags: ["adj", "f:0.5"] },
    { word: "phantasmagoric", tags: ["adj", "f:0.01"] },
    { word: "unreal", tags: ["adj", "f:4"] },
    { word: "fantasy world", tags: ["n", "f:9"] },
  ]);
  expect(word).toMatchObject({
    part: "adjective",
    meaning: "Resembling a dream: fantastic and incongruous.",
    example: "a surreal landscape",
    senses: [
      { part: "noun", meaning: "(mathematics) surreal number", example: "" },
    ],
    synonyms: ["unreal", "dreamlike"],
    antonyms: [],
  });

  // Without Datamuse, a heading like "Surreal number" still never comes first.
  expect(englishMeaning("surreal", free, null)).toMatchObject({
    meaning: "Resembling a dream: fantastic and incongruous",
    senses: [{ meaning: "Surreal number" }],
  });
});

test("usage labels go, and antonyms keep Datamuse's order", () => {
  const word = englishMeaning(
    "happy",
    null,
    {
      word: "happy",
      defs: [
        "adj\t(transitive or intransitive) Feeling joy. ",
        "adj\tLucky. ",
        "adj\tWilling. ",
        "v\tTo become happy. ",
      ],
    },
    [],
    [{ word: "sad" }, { word: "distressed" }, { word: "unhappy" }],
  );
  expect(word?.meaning).toBe("Feeling joy.");
  expect(word?.senses?.map((sense) => sense.meaning)).toEqual([
    "Lucky.",
    "To become happy.",
  ]);
  expect(word?.antonyms).toEqual(["sad", "distressed"]);
});

test("a rare first meaning can be swapped for another one, and the old one is kept", async () => {
  const { withMain, orderSenses } = await import("./words");
  const word = newWord("fast", {
    lang: "English",
    phonetic: "",
    part: "adjective",
    meaning: "Firm against attack.",
    example: "",
    senses: [{ part: "adjective", meaning: "Steadfast.", example: "" }],
  });
  const swapped = withMain(word, {
    part: "adjective",
    meaning: "Moving with great speed.",
    example: "a fast car",
  });
  expect(swapped).toMatchObject({
    meaning: "Moving with great speed.",
    example: "a fast car",
    senses: [{ meaning: "Firm against attack." }, { meaning: "Steadfast." }],
  });
  expect(
    orderSenses([
      { part: "adjective", meaning: "(dated) Firmly fixed.", example: "" },
      { part: "adjective", meaning: "Quick.", example: "" },
      { part: "adjective", meaning: "Quick.", example: "" },
    ]).map((one) => one.meaning),
  ).toEqual(["Quick.", "(dated) Firmly fixed."]);
});
