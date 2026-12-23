import { useEffect, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import type { Node as PmNode } from "@tiptap/pm/model";
import type { Note } from "../lib/db";
import {
  AI_LONGEST,
  AI_PER_DAY,
  AiProblem,
  allowGeminiToday,
  AskForGemini,
  diffWords,
  editsFor,
  fixGrammar,
  makeCards,
  type FoundCard,
  pageFromMarkdown,
  refreshLeft,
  resetTime,
  segmentsOf,
  tidyUp,
  useAi,
  type Segment,
} from "../lib/ai";
import { Sheet } from "./Sheet";
import { cardsOf } from "../lib/study";
import { markMeaning, markTerm, newHighlightId } from "../editor/studyMarks";

const button =
  "rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";

/** Tidy up rebuilds the page, so it is only for plain neotes, where nothing else hangs on its lines. */
export const canTidy = (note: Note) =>
  note.type === "note" || note.type === "blank";

type CardItem = {
  found: FoundCard;
  term: string;
  meaning: string;
  use: boolean;
};
type Item = { segment: Segment; fixed: string; choice: "use" | "keep" | null };
type Stage =
  | { kind: "choose" }
  | { kind: "working"; what: string }
  | { kind: "grammar"; doc: PmNode; items: Item[] }
  | { kind: "tidy"; doc: PmNode; page: JSONContent }
  | { kind: "cards"; doc: PmNode; segments: Segment[]; items: CardItem[] }
  | { kind: "problem"; text: string }
  | { kind: "gemini"; again: () => void };

type Props = {
  note: Note;
  editor: Editor;
  onClose: () => void;
  /** After changes went into the page, for the Undo button. */
  onApplied: () => void;
};

/** Fix grammar and Tidy up: nothing changes until the person picks what to use. */
export function AiSheet({ note, editor, onClose, onApplied }: Props) {
  const { left, own } = useAi();
  const noUses = left === 0 && !own;
  const [stage, setStage] = useState<Stage>({ kind: "choose" });
  // What was highlighted when the sheet opened.
  const [range] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    return empty ? null : { from, to };
  });

  useEffect(() => {
    void refreshLeft();
  }, []);

  const failed = (error: unknown, again?: () => void) =>
    error instanceof AskForGemini && again
      ? setStage({ kind: "gemini", again })
      : setStage({
          kind: "problem",
          text:
            error instanceof AiProblem
              ? error.message
              : "Something went wrong. Try again later.",
        });

  const fix = async () => {
    const doc = editor.state.doc;
    const segments = segmentsOf(doc, range?.from, range?.to);
    if (!segments.length)
      return setStage({ kind: "problem", text: "There is no text to fix." });
    if (segments.reduce((size, s) => size + s.text.length + 1, 0) > AI_LONGEST)
      return failed(
        new AiProblem(
          "That is too long for one use. Highlight a part, about 1,000 words at most.",
        ),
      );
    setStage({ kind: "working", what: "Fixing grammar…" });
    try {
      const fixed = await fixGrammar(segments.map((s) => s.text));
      const items = segments
        .map((segment, index) => ({
          segment,
          fixed: fixed[index],
          choice: null,
        }))
        .filter((item) => item.fixed !== item.segment.text);
      setStage({ kind: "grammar", doc, items });
    } catch (error) {
      failed(error, () => void fix());
    }
  };

  const cards = async () => {
    const doc = editor.state.doc;
    const segments = segmentsOf(doc);
    if (!segments.length)
      return setStage({ kind: "problem", text: "There is no text to use." });
    if (segments.reduce((size, s) => size + s.text.length + 1, 0) > AI_LONGEST)
      return failed(
        new AiProblem(
          "This Reviewer is too long for one use. Highlight a part, about 1,000 words at most.",
        ),
      );
    setStage({ kind: "working", what: "Looking for flashcards…" });
    try {
      const found = await makeCards(segments.map((s) => s.text));
      // Words that are flashcards already are left out.
      const have = new Set(
        cardsOf({ ...note, content: editor.getJSON() }).map((card) =>
          card.term.toLowerCase(),
        ),
      );
      const items = found
        .filter((card) => !have.has(card.term.toLowerCase()))
        .map((card) => ({
          found: card,
          term: card.term,
          meaning: card.meaning,
          use: true,
        }));
      setStage({ kind: "cards", doc, segments, items });
    } catch (error) {
      failed(error, () => void cards());
    }
  };

  const useCards = (items: CardItem[], segments: Segment[], doc: PmNode) => {
    if (!unchanged(doc)) return;
    const { state } = editor;
    const tr = state.tr;
    const taken: [number, number][] = [];
    const free = (from: number, to: number) =>
      from < to &&
      !state.doc.rangeHasMark(from, to, state.schema.marks.studyTerm) &&
      !state.doc.rangeHasMark(from, to, state.schema.marks.studyMeaning) &&
      taken.every(([a, b]) => to <= a || from >= b);
    const written: string[] = [];
    for (const item of items) {
      const term = item.term.trim();
      const meaning = item.meaning.trim();
      if (!term || !meaning) continue;
      const { found } = item;
      const edited = term !== found.term || meaning !== found.meaning;
      const termSeg = segments[found.termLine];
      const meaningSeg = segments[found.meaningLine];
      const termAt = termSeg ? termSeg.text.indexOf(term) : -1;
      const meaningAt = !meaningSeg
        ? -1
        : meaningSeg.text.indexOf(
            meaning,
            found.meaningLine === found.termLine ? termAt + term.length : 0,
          );
      const termRange: [number, number] = [
        termSeg?.from + termAt,
        termSeg?.from + termAt + term.length,
      ];
      const meaningRange: [number, number] = [
        meaningSeg?.from + meaningAt,
        meaningSeg?.from + meaningAt + meaning.length,
      ];
      if (
        !edited &&
        termAt >= 0 &&
        meaningAt >= 0 &&
        free(...termRange) &&
        free(...meaningRange)
      ) {
        // Highlighted where it is written, like the Highlighter does.
        const card = newHighlightId();
        markTerm(tr, state, termRange[0], termRange[1], card);
        markMeaning(tr, state, meaningRange[0], meaningRange[1], card);
        taken.push(termRange, meaningRange);
      } else written.push(`${term} :: ${meaning}`);
    }
    // Changed ones go at the end as "term :: meaning" lines, which are flashcards too.
    for (const line of written)
      tr.insert(
        tr.doc.content.size,
        state.schema.nodes.paragraph.create(null, state.schema.text(line)),
      );
    if (tr.docChanged) {
      editor.view.dispatch(tr);
      onApplied();
    }
    onClose();
  };

  const tidy = async () => {
    const doc = editor.state.doc;
    const text = doc.textBetween(0, doc.content.size, "\n").trim();
    if (!text)
      return setStage({ kind: "problem", text: "There is no text to tidy." });
    if (text.length > AI_LONGEST)
      return failed(
        new AiProblem(
          "This neote is too long for one use, about 1,000 words at most.",
        ),
      );
    setStage({ kind: "working", what: "Tidying up…" });
    try {
      setStage({
        kind: "tidy",
        doc,
        page: pageFromMarkdown(await tidyUp(text)),
      });
    } catch (error) {
      failed(error, () => void tidy());
    }
  };

  /** Only into the page as it was sent: typing in between would put words in the wrong places. */
  const unchanged = (doc: PmNode) => {
    if (editor.state.doc.eq(doc)) return true;
    setStage({
      kind: "problem",
      text: "The neote changed while the AI was working, so nothing was put in. Try again.",
    });
    return false;
  };

  const useFixes = (items: Item[], doc: PmNode) => {
    if (!unchanged(doc)) return;
    const tr = editor.state.tr;
    items
      .flatMap((item) => editsFor(item.segment, item.fixed))
      .sort((a, b) => b.from - a.from)
      .forEach((edit) =>
        edit.text
          ? tr.insertText(edit.text, edit.from, edit.to)
          : tr.delete(edit.from, edit.to),
      );
    if (tr.docChanged) {
      editor.view.dispatch(tr);
      onApplied();
    }
    onClose();
  };

  const useTidy = (page: JSONContent, doc: PmNode) => {
    if (!unchanged(doc)) return;
    const tr = editor.state.tr.replaceWith(
      0,
      editor.state.doc.content.size,
      editor.schema.nodeFromJSON(page).content,
    );
    editor.view.dispatch(tr);
    onApplied();
    onClose();
  };

  const leftText = own
    ? `Using your own ${own.provider === "gemini" ? "Gemini" : "Cloudflare"} key. It is not counted in the ${AI_PER_DAY} a day.`
    : left === null
      ? null
      : left === 0
        ? `No AI uses left today. They start again at ${resetTime()}.`
        : `${left} of ${AI_PER_DAY} AI uses left today.`;

  return (
    <Sheet title="AI help" onClose={onClose}>
      {stage.kind === "choose" && (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            autoFocus
            disabled={noUses}
            onClick={() => void fix()}
            className={`${button} bg-todo text-left text-on-type`}
          >
            Fix grammar
            <span className="block text-sm font-normal">
              Spelling, grammar and punctuation in{" "}
              {range ? "the highlighted text" : "the whole neote"}. You pick
              which changes to use.
            </span>
          </button>
          {note.type === "reviewer" && (
            <button
              type="button"
              disabled={noUses}
              onClick={() => void cards()}
              className={`${button} bg-surface text-left`}
            >
              Make flashcards
              <span className="block text-sm font-normal">
                Finds words and their meanings in this Reviewer and highlights
                them. You pick which to keep.
              </span>
            </button>
          )}
          {canTidy(note) && (
            <button
              type="button"
              disabled={noUses}
              onClick={() => void tidy()}
              className={`${button} bg-surface text-left`}
            >
              Tidy up
              <span className="block text-sm font-normal">
                Turns the whole neote into headings and lists. You see it first.
              </span>
            </button>
          )}
          {leftText && <p className="text-sm font-bold">{leftText}</p>}
          <p className="text-sm">
            {own
              ? own.provider === "gemini"
                ? "Your text goes to Google's Gemini with your key. Free Gemini keys let Google use it to improve its products."
                : "Your text goes to Cloudflare's AI with your key, only to get the answer."
              : "Each try uses one, even if you cancel. Your text goes to Cloudflare's AI only to get the answer, and is not kept."}
          </p>
        </div>
      )}

      {stage.kind === "gemini" && (
        <div className="flex flex-col gap-3">
          <p>
            The shared free AI is used up for today. Neotes can use Google's
            Gemini instead until it starts again at {resetTime()}.
          </p>
          <p className="text-sm">
            Google's free Gemini may keep your text to improve its products, and
            people at Google may read it. Don't use it for anything private. It
            still counts as one of your {AI_PER_DAY} a day.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => {
                allowGeminiToday();
                stage.again();
              }}
              className={`${button} bg-todo text-on-type`}
            >
              Use Gemini today
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Not now
            </button>
          </div>
        </div>
      )}

      {stage.kind === "working" && (
        <p role="status" className="py-6 text-center font-bold">
          {stage.what}
        </p>
      )}

      {stage.kind === "problem" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert">{stage.text}</p>
          <button
            type="button"
            onClick={() => setStage({ kind: "choose" })}
            className={`${button} bg-surface`}
          >
            Back
          </button>
        </div>
      )}

      {stage.kind === "grammar" &&
        (stage.items.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p role="status">No mistakes found. Nothing to change.</p>
            {leftText && <p className="text-sm">{leftText}</p>}
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Close
            </button>
          </div>
        ) : (
          <GrammarPreview
            items={stage.items}
            onChoose={(index, choice) =>
              setStage((now) =>
                now.kind === "grammar"
                  ? {
                      ...now,
                      items: now.items.map((item, i) =>
                        i === index ? { ...item, choice } : item,
                      ),
                    }
                  : now,
              )
            }
            onUse={(items) => useFixes(items, stage.doc)}
            onCancel={onClose}
          />
        ))}

      {stage.kind === "cards" &&
        (stage.items.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p role="status">
              No new flashcards found. Words that are flashcards already are
              left out.
            </p>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Close
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              Found {stage.items.length}. Untick any you don't want, or change
              the words. Nothing has changed yet.
            </p>
            <ul className="flex flex-col gap-2">
              {stage.items.map((item, index) => {
                const change = (changes: Partial<CardItem>) =>
                  setStage((now) =>
                    now.kind === "cards"
                      ? {
                          ...now,
                          items: now.items.map((one, i) =>
                            i === index ? { ...one, ...changes } : one,
                          ),
                        }
                      : now,
                  );
                return (
                  <li
                    key={index}
                    className={`flex gap-2.5 rounded-button border-2 border-ink bg-paper p-2.5 ${item.use ? "" : "opacity-60"}`}
                  >
                    <input
                      type="checkbox"
                      checked={item.use}
                      onChange={(event) =>
                        change({ use: event.target.checked })
                      }
                      aria-label={`Keep ${item.term}`}
                      className="mt-2 size-5 shrink-0 accent-[var(--color-todo)]"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <input
                        value={item.term}
                        onChange={(event) =>
                          change({ term: event.target.value })
                        }
                        aria-label="Word"
                        className="w-full rounded-chip border-2 border-ink/40 bg-surface px-2 py-1 font-bold"
                      />
                      <textarea
                        value={item.meaning}
                        rows={2}
                        onChange={(event) =>
                          change({ meaning: event.target.value })
                        }
                        aria-label="Meaning"
                        className="w-full resize-none rounded-chip border-2 border-ink/40 bg-surface px-2 py-1 text-sm"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-sm">
              Kept as written, they are highlighted in place. Changed ones are
              added at the end as "word :: meaning" lines.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!stage.items.some((item) => item.use)}
                onClick={() =>
                  useCards(
                    stage.items.filter((item) => item.use),
                    stage.segments,
                    stage.doc,
                  )
                }
                className={`${button} bg-todo text-on-type`}
              >
                {(() => {
                  const count = stage.items.filter((item) => item.use).length;
                  return `Add ${count} flashcard${count === 1 ? "" : "s"}`;
                })()}
              </button>
              <button
                type="button"
                onClick={onClose}
                className={`${button} bg-surface`}
              >
                Cancel
              </button>
            </div>
          </div>
        ))}

      {stage.kind === "tidy" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Your neote would look like this. Nothing has changed yet.
          </p>
          <div className="max-h-[50vh] overflow-y-auto rounded-button border-2 border-ink bg-paper p-3">
            <PagePreview page={stage.page} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => useTidy(stage.page, stage.doc)}
              className={`${button} bg-todo text-on-type`}
            >
              Use this
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`${button} bg-surface`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Changes({ before, after }: { before: string; after: string }) {
  return (
    <p className="leading-relaxed break-words">
      {diffWords(before, after).map((part, index) =>
        part.kind === "same" ? (
          <span key={index}>{part.text}</span>
        ) : part.kind === "gone" ? (
          <del
            key={index}
            className="rounded-sm bg-[#f8b4b4] text-[#7a1010] decoration-2"
          >
            {part.text}
          </del>
        ) : (
          <ins
            key={index}
            className="rounded-sm bg-[#b7ecc7] text-[#0d5326] no-underline"
          >
            {part.text}
          </ins>
        ),
      )}
    </p>
  );
}

function GrammarPreview({
  items,
  onChoose,
  onUse,
  onCancel,
}: {
  items: Item[];
  onChoose: (index: number, choice: "use" | "keep") => void;
  onUse: (items: Item[]) => void;
  onCancel: () => void;
}) {
  const chosen = items.filter((item) => item.choice === "use");
  if (items.length === 1)
    return (
      <div className="flex flex-col gap-3">
        <Changes before={items[0].segment.text} after={items[0].fixed} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => onUse(items)}
            className={`${button} bg-todo text-on-type`}
          >
            Use this
          </button>
          <button
            type="button"
            onClick={onCancel}
            className={`${button} bg-surface`}
          >
            Keep mine
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {items.length} lines would change. Crossed out is yours, green is the
        fix. Nothing has changed yet.
      </p>
      <ul className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li
            key={item.segment.from}
            className="rounded-button border-2 border-ink bg-paper p-2.5"
          >
            <Changes before={item.segment.text} after={item.fixed} />
            <div className="mt-2 flex gap-2 text-sm">
              <button
                type="button"
                aria-pressed={item.choice === "use"}
                onClick={() => onChoose(index, "use")}
                className={`${button} py-1 ${item.choice === "use" ? "bg-todo text-on-type" : "bg-surface"}`}
              >
                Use this
              </button>
              <button
                type="button"
                aria-pressed={item.choice === "keep"}
                onClick={() => onChoose(index, "keep")}
                className={`${button} py-1 ${item.choice === "keep" ? "bg-ink text-surface" : "bg-surface"}`}
              >
                Keep mine
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onUse(items)}
          className={`${button} bg-todo text-on-type`}
        >
          Use all
        </button>
        <button
          type="button"
          disabled={chosen.length === 0}
          onClick={() => onUse(chosen)}
          className={`${button} bg-surface`}
        >
          {chosen.length ? `Use ${chosen.length} picked` : "Use picked"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`${button} bg-surface`}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

const textOf = (node: JSONContent): string =>
  node.text ?? (node.content ?? []).map(textOf).join("");

/** A simple drawing of Tidy up's page, before it is used. */
function PagePreview({ page }: { page: JSONContent }) {
  return (
    <div className="flex flex-col gap-1.5">
      {(page.content ?? []).map((block, index) => {
        if (block.type === "heading")
          return (
            <p key={index} className="mt-1 font-display text-lg font-bold">
              {textOf(block)}
            </p>
          );
        if (block.type === "taskList")
          return (
            <ul key={index} className="flex flex-col gap-1">
              {(block.content ?? []).map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 size-3.5 shrink-0 rounded-[3px] border-2 border-ink" />
                  {textOf(item)}
                </li>
              ))}
            </ul>
          );
        if (block.type === "bulletList" || block.type === "orderedList") {
          const List = block.type === "bulletList" ? "ul" : "ol";
          return (
            <List
              key={index}
              className={`pl-5 ${block.type === "bulletList" ? "list-disc" : "list-decimal"}`}
            >
              {(block.content ?? []).map((item, i) => (
                <li key={i}>{textOf(item)}</li>
              ))}
            </List>
          );
        }
        return <p key={index}>{textOf(block)}</p>;
      })}
    </div>
  );
}
