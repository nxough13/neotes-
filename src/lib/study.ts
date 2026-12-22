import type { Note } from "./db";
import { noteLines, PAIR } from "./noteText";
import { wordsIn } from "./words";

/** One thing to learn, with one or more meanings: a highlighted word, a `term :: answer` line, or a saved word. */
export type Card = { term: string; answers: string[] };

/** Highlighted words and meanings, then `term :: answer` lines; or the words of a Words neote that are not learned yet. */
export function cardsOf(note: Note, { includeLearned = false } = {}): Card[] {
  if (note.type === "word") {
    return wordsIn(note.content)
      .filter((word) => word.meaning && (includeLearned || !word.learned))
      .map((word) => ({ term: word.term, answers: [word.meaning] }));
  }
  const lines = noteLines(note.content).flatMap((line) => {
    const pair = PAIR.exec(line.text);
    return pair ? [{ term: pair[1].trim(), answers: [pair[2].trim()] }] : [];
  });
  // The same term twice is one card with every meaning.
  const byTerm = new Map<string, Card>();
  for (const card of [...highlightCards(note.content), ...lines]) {
    const same = byTerm.get(card.term.toLowerCase());
    if (!same)
      byTerm.set(card.term.toLowerCase(), {
        term: card.term,
        answers: [...card.answers],
      });
    else
      for (const answer of card.answers)
        if (!hasAnswer(same, answer)) same.answers.push(answer);
  }
  return [...byTerm.values()];
}

const hasAnswer = (card: Card, answer: string) =>
  card.answers.some((one) => one.toLowerCase() === answer.toLowerCase());

type Json = {
  type?: string;
  text?: string;
  marks?: { type: string; attrs?: Record<string, string> }[];
  content?: Json[];
};

/**
 * Words marked with the Highlighter and their meanings. A highlight is the text that carries the same mark,
 * one piece after another; a copy of it somewhere else is left out.
 */
export function highlightCards(content: unknown): Card[] {
  if (!content) return [];
  const terms = new Map<string, { text: string; open: boolean }>();
  const meanings = new Map<
    string,
    { card: string; text: string; open: boolean }
  >();
  let last: string[] = [];
  let newBlock = false;
  const add = <T extends { text: string; open: boolean }>(
    map: Map<string, T>,
    key: string,
    text: string,
    make: () => T,
  ) => {
    const found = map.get(key);
    if (!found) map.set(key, { ...make(), text, open: true });
    else if (found.open) found.text += (newBlock ? " " : "") + text;
  };
  const walk = (node: Json | null) => {
    if (!node) return;
    if (node.type === "text") {
      const here: string[] = [];
      for (const mark of node.marks ?? []) {
        if (mark.type === "studyTerm" && mark.attrs?.card) {
          here.push(`t${mark.attrs.card}`);
          add(terms, mark.attrs.card, node.text ?? "", () => ({
            text: "",
            open: true,
          }));
        }
        if (
          mark.type === "studyMeaning" &&
          mark.attrs?.card &&
          mark.attrs.part
        ) {
          here.push(`m${mark.attrs.part}`);
          const card = mark.attrs.card;
          add(meanings, mark.attrs.part, node.text ?? "", () => ({
            card,
            text: "",
            open: true,
          }));
        }
      }
      // A highlight that something else came after is finished.
      for (const key of last) {
        if (here.includes(key)) continue;
        const one =
          key[0] === "t" ? terms.get(key.slice(1)) : meanings.get(key.slice(1));
        if (one) one.open = false;
      }
      last = here;
      newBlock = false;
      return;
    }
    if (node.content) {
      if (node.type !== "doc") newBlock = true;
      node.content.forEach(walk);
    }
  };
  walk(content as Json);
  const clean = (text: string) => text.replace(/\s+/g, " ").trim();
  return [...terms]
    .map(([card, { text }]) => ({
      term: clean(text),
      answers: [
        ...new Set(
          [...meanings.values()]
            .filter((one) => one.card === card)
            .map((one) => clean(one.text)),
        ),
      ].filter(Boolean),
    }))
    .filter((card) => card.term && card.answers.length > 0);
}

/** Where a line like "Photosynthesis - how plants make food" splits into a word and its meaning. */
export type Suggestion = {
  termFrom: number;
  termTo: number;
  meaningFrom: number;
  meaningTo: number;
};

const SPLIT = /\s[-\u2013\u2014=]\s|:\s|\s(is|are|means|refers to)\s/i;

/** Offsets in `text` for "Make this a flashcard?", or null when the line does not look like one. */
export function suggestCard(text: string): Suggestion | null {
  if (text.includes("::")) return null;
  const split = SPLIT.exec(text);
  if (!split || split.index === 0) return null;
  const termFrom = text.length - text.trimStart().length;
  const termTo = text.slice(0, split.index).trimEnd().length;
  const term = text.slice(termFrom, termTo);
  const words = term.split(/\s+/).length;
  if (words > (split[1] ? 4 : 6) || term.length > 60 || /[.!?]/.test(term))
    return null;
  const rest = split.index + split[0].length;
  const meaningFrom =
    rest + (text.slice(rest).length - text.slice(rest).trimStart().length);
  const meaningTo = text.replace(/[\s.;,]+$/, "").length;
  if (meaningTo - meaningFrom < 2) return null;
  return { termFrom, termTo, meaningFrom, meaningTo };
}

export function shuffle<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [out[index], out[other]] = [out[other], out[index]];
  }
  return out;
}

export type Question = { card: Card; choices: string[]; right: number };

/** Answers of the other cards that are not also an answer of this one. */
const othersOf = (card: Card, all: Card[]) =>
  [
    ...new Set(
      all.filter((other) => other !== card).flatMap((other) => other.answers),
    ),
  ].filter((answer) => !hasAnswer(card, answer));

/**
 * Up to four choices: one meaning of the word, and others taken from the other cards.
 * Another meaning of the same word is never a wrong choice.
 */
export function makeQuestion(
  card: Card,
  all: Card[],
  random = Math.random,
): Question {
  const answer = card.answers[Math.floor(random() * card.answers.length)];
  const wrong = shuffle(othersOf(card, all), random).slice(0, 3);
  const choices = shuffle([answer, ...wrong], random);
  return { card, choices, right: choices.indexOf(answer) };
}

export const MAX_QUESTIONS = 20;

/** A quiz needs at least two different answers to choose from. */
export const canQuiz = (cards: Card[]) =>
  cards.some((card) => othersOf(card, cards).length > 0);

/** A flashcard round: "Again" cards go to the end and come back. */
export type Round = {
  queue: Card[];
  done: number;
  again: number;
  total: number;
};

export const startRound = (cards: Card[], random = Math.random): Round => ({
  queue: shuffle(cards, random),
  done: 0,
  again: 0,
  total: cards.length,
});

export function answerCard(round: Round, knew: boolean): Round {
  const [card, ...rest] = round.queue;
  if (!card) return round;
  return knew
    ? { ...round, queue: rest, done: round.done + 1 }
    : { ...round, queue: [...rest, card], again: round.again + 1 };
}

/** How each term has gone, kept on this device for each neote. */
export type Progress = Record<string, { right: number; missed: number }>;

const progressKey = (noteId: string) => `neotes-study-${noteId}`;

export function loadProgress(noteId: string): Progress {
  try {
    return JSON.parse(localStorage.getItem(progressKey(noteId)) ?? "{}");
  } catch {
    return {};
  }
}

export function record(noteId: string, term: string, right: boolean): Progress {
  const progress = loadProgress(noteId);
  const key = term.toLowerCase();
  const before = progress[key] ?? { right: 0, missed: 0 };
  progress[key] = right
    ? { ...before, right: before.right + 1 }
    : { ...before, missed: before.missed + 1 };
  localStorage.setItem(progressKey(noteId), JSON.stringify(progress));
  return progress;
}

/** Known means the last answers went well: right more often than missed. */
export const isKnown = (progress: Progress, term: string) => {
  const one = progress[term.toLowerCase()];
  return Boolean(one && one.right > one.missed);
};

/** The terms missed most, at least twice. */
export const keepsMissing = (progress: Progress, cards: Card[]) =>
  cards
    .map((card) => ({
      term: card.term,
      missed: progress[card.term.toLowerCase()]?.missed ?? 0,
    }))
    .filter((one) => one.missed >= 2)
    .sort((a, b) => b.missed - a.missed)
    .slice(0, 3);
