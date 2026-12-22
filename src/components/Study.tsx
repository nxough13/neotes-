import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, Check, X } from "lucide-react";
import { examCountdown } from "../lib/dates";
import type { Note } from "../lib/db";
import {
  answerCard,
  isKnown,
  keepsMissing,
  loadProgress,
  makeQuestion,
  MAX_QUESTIONS,
  record,
  shuffle,
  startRound,
  type Card,
  type Question,
} from "../lib/study";

export type StudyMode = "flashcards" | "quiz";

type Props = {
  note: Note;
  mode: StudyMode;
  cards: Card[];
  onMode: (mode: StudyMode) => void;
  onClose: () => void;
};

const button =
  "h-11 flex-1 rounded-button border-2 border-ink px-3 font-bold lift";
const label = "text-[11px] font-bold tracking-[0.06em] opacity-75";

/** Flashcards or a quiz, over the whole page. Escape or Back leaves. */
export function Study({ note, mode, cards: given, onMode, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  // The cards as they were when studying began: typing in the neote meanwhile changes nothing here.
  const [cards] = useState(given);
  // A new key starts over, for "Study again" and "Retry missed".
  const [run, setRun] = useState<{ key: number; cards: Card[] }>({
    key: 0,
    cards,
  });

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const restart = (next: Card[], nextMode = mode) => {
    onMode(nextMode);
    setRun({ key: run.key + 1, cards: next });
  };

  return (
    <motion.div
      ref={panel}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={mode === "flashcards" ? "Flashcards" : "Quiz"}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.16 }}
      className="absolute inset-0 z-20 flex flex-col bg-surface outline-none"
    >
      {mode === "flashcards" ? (
        <Flashcards
          key={run.key}
          note={note}
          cards={run.cards}
          onClose={onClose}
          onAgain={restart}
        />
      ) : (
        <Quiz
          key={run.key}
          note={note}
          cards={run.cards}
          all={cards}
          onClose={onClose}
          onRetry={restart}
        />
      )}
    </motion.div>
  );
}

function Header({
  title,
  count,
  onClose,
}: {
  title: string;
  count: string;
  onClose: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 border-b-2 border-rule px-3.5 py-2.5">
      <button
        type="button"
        aria-label="Back to the neote"
        title="Back (Esc)"
        onClick={onClose}
        className="grid size-9 place-items-center rounded-button border-2 border-ink"
      >
        <ArrowLeft size={18} strokeWidth={2.4} aria-hidden />
      </button>
      <h2 className="flex-1 font-display text-lg font-bold">{title}</h2>
      <span className="text-xs font-bold opacity-75">{count}</span>
    </div>
  );
}

function Bar({
  value,
  total,
  color,
}: {
  value: number;
  total: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs font-bold">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
        className="h-2.5 flex-1 overflow-hidden rounded-full border-2 border-ink"
      >
        <div
          className={`h-full ${color} transition-[width]`}
          style={{ width: `${(value / Math.max(total, 1)) * 100}%` }}
        />
      </div>
      {value} / {total}
    </div>
  );
}

/** A paper index card: a red line under the label, blue lines below. */
function IndexCard({
  top,
  source,
  children,
}: {
  top: string;
  source: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative mx-1.5 mt-1">
      <div
        aria-hidden
        className="absolute inset-0 translate-x-1.5 translate-y-2.5 rounded-[14px] border-2 border-on-type bg-[#f3ebd2]"
      />
      <div className="relative flex h-60 flex-col overflow-hidden rounded-[14px] border-[2.5px] border-on-type bg-white text-on-type">
        <div className="flex h-7.5 shrink-0 items-center border-b-2 border-[#e7a79f] px-3 text-[11px] font-bold text-[#6a5f3a]">
          {top}
          <span className="ml-auto truncate pl-2">{source}</span>
        </div>
        <div className="index-lines flex flex-1 flex-col items-center justify-center gap-2 overflow-y-auto px-4 text-center">
          {children}
        </div>
      </div>
    </div>
  );
}

function Flashcards({
  note,
  cards,
  onClose,
  onAgain,
}: {
  note: Note;
  cards: Card[];
  onClose: () => void;
  onAgain: (cards: Card[], mode?: StudyMode) => void;
}) {
  const reduced = useReducedMotion();
  const [round, setRound] = useState(() => startRound(cards));
  const [flipped, setFlipped] = useState(false);
  const [missed, setMissed] = useState<Card[]>([]);
  const card = round.queue[0];

  const answer = (knew: boolean) => {
    if (!card || !flipped) return;
    record(note.id, card.term, knew);
    if (!knew && !missed.includes(card)) setMissed([...missed, card]);
    setRound(answerCard(round, knew));
    setFlipped(false);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("button") &&
        event.key === " "
      )
        return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (card) setFlipped((now) => !now);
      }
      if (event.key === "1") answer(false);
      if (event.key === "2") answer(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!card) {
    return (
      <>
        <Header
          title="Flashcards"
          count={`${round.total} / ${round.total}`}
          onClose={onClose}
        />
        <div className="flex flex-1 flex-col items-center justify-center gap-2 bg-paper p-6 text-center">
          <Check
            size={40}
            strokeWidth={3}
            aria-hidden
            className="text-reviewer"
          />
          <p className="font-display text-2xl font-bold">
            All {round.total} cards done
          </p>
          <p className="text-sm">
            {missed.length === 0
              ? "You knew every one the first time."
              : `${missed.length} needed another go: ${missed
                  .map((one) => one.term)
                  .slice(0, 4)
                  .join(", ")}${missed.length > 4 ? "…" : ""}`}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 border-t-2 border-rule px-3.5 py-2.5">
          {missed.length > 0 && (
            <button
              type="button"
              onClick={() => onAgain(missed)}
              className={`${button} bg-todo text-on-type`}
            >
              Again with missed
            </button>
          )}
          <button
            type="button"
            onClick={() => onAgain(cards, "quiz")}
            className={`${button} bg-prompt text-on-type`}
          >
            Take the quiz
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`${button} bg-surface`}
          >
            Done
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title="Flashcards"
        count={`${round.done + 1} / ${round.total}`}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5">
        <Bar value={round.done} total={round.total} color="bg-reviewer" />
        <button
          type="button"
          aria-label={
            flipped
              ? `${card.term}: ${card.answers.join("; ")}. Tap to see the term`
              : `${card.term}. Tap to see the answer`
          }
          onClick={() => setFlipped(!flipped)}
          className="block w-full text-left"
        >
          <motion.div
            key={`${card.term}-${flipped}`}
            initial={
              reduced
                ? false
                : { rotateY: flipped ? -90 : 0, opacity: flipped ? 0.4 : 0 }
            }
            animate={{ rotateY: 0, opacity: 1 }}
            transition={{ duration: 0.18 }}
          >
            <IndexCard
              top={flipped ? "ANSWER" : "TERM"}
              source={note.title || "Untitled"}
            >
              {flipped ? (
                <>
                  <span className="text-[13px] font-bold text-[#6a5f3a]">
                    {card.term}
                  </span>
                  {card.answers.length === 1 ? (
                    <span className="font-display text-2xl leading-tight font-bold wrap-anywhere">
                      {card.answers[0]}
                    </span>
                  ) : (
                    <ul className="flex list-disc flex-col gap-1 pl-6 text-left font-display text-lg leading-snug font-bold wrap-anywhere">
                      {card.answers.map((answer) => (
                        <li key={answer}>{answer}</li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <>
                  <span className="font-display text-3xl font-bold wrap-anywhere">
                    {card.term}
                  </span>
                  <span className="text-xs text-[#6a5f3a]">
                    Tap the card to flip
                  </span>
                </>
              )}
            </IndexCard>
          </motion.div>
        </button>
        <p className="mt-2 text-center text-xs opacity-75">
          Space to flip · 1 Again · 2 Got it
        </p>
        <div className="flex-1" />
        {flipped && (
          <>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => answer(false)}
                className={`${button} bg-white text-on-type`}
              >
                Again
              </button>
              <button
                type="button"
                onClick={() => answer(true)}
                className={`${button} bg-reviewer text-on-type`}
              >
                Got it
              </button>
            </div>
            <p className="text-center text-[11px] opacity-75">
              "Again" cards come back at the end of this round
            </p>
          </>
        )}
      </div>
    </>
  );
}

type Answer = { question: Question; picked: number };

function Quiz({
  note,
  cards,
  all,
  onClose,
  onRetry,
}: {
  note: Note;
  cards: Card[];
  all: Card[];
  onClose: () => void;
  onRetry: (cards: Card[]) => void;
}) {
  // Wrong choices come from every card, also on a retry of a few.
  const questions = useMemo(
    () =>
      shuffle(cards)
        .map((card) => makeQuestion(card, all))
        // A word whose meanings are the only answers there are has nothing to choose between.
        .filter((question) => question.choices.length > 1)
        .slice(0, MAX_QUESTIONS),
    [cards, all],
  );
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  const index = answers.length;
  const question = questions[index];

  const pick = (choice: number) => {
    if (picked !== null || !question) return;
    setPicked(choice);
    record(note.id, question.card.term, choice === question.right);
  };
  const goOn = () => {
    if (picked === null) return;
    setAnswers([...answers, { question, picked }]);
    setPicked(null);
  };

  useEffect(() => {
    if (picked !== null) next.current?.focus({ preventScroll: true });
  }, [picked]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const number = Number(event.key);
      if (question && number >= 1 && number <= question.choices.length)
        pick(number - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!question) {
    const wrong = answers.filter((one) => one.picked !== one.question.right);
    const score = answers.length - wrong.length;
    const percent = Math.round((score / Math.max(answers.length, 1)) * 100);
    const progress = loadProgress(note.id);
    const known = all.filter((card) => isKnown(progress, card.term)).length;
    const missing = keepsMissing(progress, all);
    return (
      <>
        <Header title="Quiz results" count="" onClose={onClose} />
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-paper p-4">
          <div className="flex items-center gap-3.5">
            <div
              className="grid size-23 shrink-0 place-items-center rounded-full border-[3px] border-ink"
              style={{
                background: `conic-gradient(var(--color-reviewer) 0 ${percent}%, var(--color-surface) ${percent}% 100%)`,
              }}
            >
              <div className="grid size-15.5 place-items-center rounded-full border-2 border-ink bg-paper font-display text-xl font-bold">
                {score}/{answers.length}
              </div>
            </div>
            <div>
              <p className="font-display text-2xl font-bold">
                {percent === 100
                  ? "Perfect!"
                  : percent >= 70
                    ? "Nice work!"
                    : percent >= 40
                      ? "Getting there"
                      : "Keep going"}
              </p>
              <p className="text-[13px]">
                {percent}% · {note.title || "Untitled"}
                {note.examDate && (
                  <>
                    <br />
                    Exam {examCountdown(note.examDate).toLowerCase()}
                  </>
                )}
              </p>
            </div>
          </div>
          {wrong.length > 0 && (
            <>
              <h3 className={`${label} mt-1.5`}>YOU MISSED</h3>
              <ul className="flex flex-col gap-1.5">
                {wrong.map(({ question: one, picked: choice }) => (
                  <li
                    key={one.card.term}
                    className="rounded-[10px] border-2 border-ink bg-surface px-2.5 py-2"
                  >
                    <p className="text-sm font-bold">{one.card.term}</p>
                    <p className="mt-0.5 text-xs">
                      <span className="font-bold underline decoration-reviewer decoration-[3px]">
                        {one.choices[one.right]}
                      </span>
                      {" · "}
                      <span className="line-through opacity-65">
                        {one.choices[choice]}
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className={`${label} mt-1.5`}>PROGRESS</h3>
          <p className="text-[13px] leading-relaxed">
            Known: {known} of {all.length} {all.length === 1 ? "term" : "terms"}
            {missing.length > 0 && (
              <>
                <br />
                Keeps missing:{" "}
                {missing
                  .map((one) => `${one.term} (${one.missed} times)`)
                  .join(", ")}
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 border-t-2 border-rule px-3.5 py-2.5">
          {wrong.length > 0 && (
            <button
              type="button"
              onClick={() => onRetry(wrong.map((one) => one.question.card))}
              className={`${button} bg-todo text-on-type`}
            >
              Retry missed
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${button} bg-surface`}
          >
            Done
          </button>
        </div>
      </>
    );
  }

  const answered = picked !== null;
  const letters = "ABCD";
  return (
    <>
      <Header
        title="Quiz"
        count={`Q${index + 1} of ${questions.length}`}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-paper px-4 py-3.5">
        <Bar
          value={index + (answered ? 1 : 0)}
          total={questions.length}
          color="bg-prompt"
        />
        <p className={`${label} mt-1`}>WHAT DOES THIS MEAN?</p>
        <p className="font-display text-[26px] leading-tight font-bold wrap-anywhere">
          {question.card.term}
        </p>
        <div role="group" aria-label="Choices" className="flex flex-col gap-2">
          {question.choices.map((choice, number) => {
            const isRight = number === question.right;
            const isPicked = number === picked;
            const look = !answered
              ? "bg-surface"
              : isRight
                ? "bg-reviewer text-on-type shadow-[3px_3px_0_var(--color-hard-shadow)]"
                : isPicked
                  ? "bg-prompt text-on-type shadow-[3px_3px_0_var(--color-hard-shadow)]"
                  : "bg-surface opacity-70";
            return (
              <button
                key={choice}
                type="button"
                disabled={answered}
                onClick={() => pick(number)}
                aria-label={`${letters[number]}: ${choice}${answered && isRight ? ", right answer" : ""}${answered && isPicked && !isRight ? ", your pick, wrong" : ""}`}
                className={`flex items-center gap-2.5 rounded-button border-2 border-ink px-3 py-2.5 text-left text-sm disabled:cursor-default ${look}`}
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-[7px] border-2 border-ink bg-white text-xs font-bold text-on-type">
                  {letters[number]}
                </span>
                <span className="flex-1 wrap-anywhere">{choice}</span>
                {answered && isRight && (
                  <Check size={16} strokeWidth={3} aria-hidden />
                )}
                {answered && isPicked && !isRight && (
                  <X size={16} strokeWidth={3} aria-hidden />
                )}
              </button>
            );
          })}
        </div>
        <p
          role="status"
          className="border-t border-dashed border-rule pt-2 text-xs"
        >
          {!answered
            ? "Press 1 to 4, or tap a choice."
            : picked === question.right
              ? "Right!"
              : "Not quite. Choices come from the other answers in this neote."}
        </p>
      </div>
      <div className="flex shrink-0 border-t-2 border-rule px-3.5 py-2.5">
        <button
          ref={next}
          type="button"
          disabled={!answered}
          onClick={goOn}
          className={`${button} bg-accent text-on-type disabled:opacity-50`}
        >
          {index + 1 === questions.length ? "See results" : "Next question"}
        </button>
      </div>
    </>
  );
}
