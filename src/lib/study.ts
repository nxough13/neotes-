import type { Note } from "./db";
import { noteLines, PAIR } from "./noteText";
import { wordsIn } from "./words";

/** One thing to learn: a reviewer line, or a saved word. */
export type Card = { term: string; answer: string };

/** Reviewer lines `term :: answer`, or the words of a Words neote that are not learned yet. */
export function cardsOf(note: Note, { includeLearned = false } = {}): Card[] {
  if (note.type === "word") {
    return wordsIn(note.content)
      .filter((word) => word.meaning && (includeLearned || !word.learned))
      .map((word) => ({ term: word.term, answer: word.meaning }));
  }
  const cards = noteLines(note.content).flatMap((line) => {
    const pair = PAIR.exec(line.text);
    return pair ? [{ term: pair[1].trim(), answer: pair[2].trim() }] : [];
  });
  // The same term twice would be one card shown twice.
  const seen = new Set<string>();
  return cards.filter((card) => !seen.has(card.term.toLowerCase()) && seen.add(card.term.toLowerCase()));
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

/** Up to four choices: the right answer and others taken from the other cards. */
export function makeQuestion(card: Card, all: Card[], random = Math.random): Question {
  const wrong = shuffle(
    [...new Set(all.map((other) => other.answer))].filter((answer) => answer.toLowerCase() !== card.answer.toLowerCase()),
    random,
  ).slice(0, 3);
  const choices = shuffle([card.answer, ...wrong], random);
  return { card, choices, right: choices.indexOf(card.answer) };
}

export const MAX_QUESTIONS = 20;

/** A quiz needs at least two different answers to choose from. */
export const canQuiz = (cards: Card[]) => new Set(cards.map((card) => card.answer.toLowerCase())).size >= 2;

/** A flashcard round: "Again" cards go to the end and come back. */
export type Round = { queue: Card[]; done: number; again: number; total: number };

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
  progress[key] = right ? { ...before, right: before.right + 1 } : { ...before, missed: before.missed + 1 };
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
    .map((card) => ({ term: card.term, missed: progress[card.term.toLowerCase()]?.missed ?? 0 }))
    .filter((one) => one.missed >= 2)
    .sort((a, b) => b.missed - a.missed)
    .slice(0, 3);
