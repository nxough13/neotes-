import { Extension, Mark, mergeAttributes, type Editor } from "@tiptap/react";
import type { Node as DocNode, Mark as DocMark } from "@tiptap/pm/model";
import {
  Plugin,
  PluginKey,
  type EditorState,
  type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { suggestCard } from "../lib/study";

export const newHighlightId = () => crypto.randomUUID().slice(0, 8);

/** A word marked with the Highlighter. `card` ties it to its meanings. */
export const StudyTerm = Mark.create({
  name: "studyTerm",
  inclusive: false,
  excludes: "studyTerm studyMeaning",
  addAttributes: () => ({
    card: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-study-term"),
      renderHTML: (attrs) => ({ "data-study-term": attrs.card }),
    },
  }),
  parseHTML: () => [{ tag: "span[data-study-term]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { class: "study-term" }),
    0,
  ],
});

/** One meaning of a highlighted word. Each meaning has its own `part`, so two of them never run together. */
export const StudyMeaning = Mark.create({
  name: "studyMeaning",
  inclusive: false,
  excludes: "studyTerm studyMeaning",
  addAttributes: () => ({
    card: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-study-meaning"),
      renderHTML: (attrs) => ({ "data-study-meaning": attrs.card }),
    },
    part: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-part"),
      renderHTML: (attrs) => ({ "data-part": attrs.part }),
    },
  }),
  parseHTML: () => [{ tag: "span[data-study-meaning]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { class: "study-meaning" }),
    0,
  ],
});

export type Highlight = {
  kind: "term" | "meaning";
  card: string;
  part: string | null;
  from: number;
  to: number;
};

/** Every highlight in the doc, each one piece after another joined up. */
export function highlightsIn(doc: DocNode): Highlight[] {
  const found: Highlight[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return true;
    for (const mark of node.marks) {
      const kind =
        mark.type.name === "studyTerm"
          ? "term"
          : mark.type.name === "studyMeaning"
            ? "meaning"
            : null;
      if (!kind) continue;
      const part = kind === "meaning" ? (mark.attrs.part as string) : null;
      const before = [...found]
        .reverse()
        .find(
          (one) =>
            one.kind === kind &&
            one.card === mark.attrs.card &&
            one.part === part,
        );
      if (before && before.to === pos) before.to = pos + node.nodeSize;
      else
        found.push({
          kind,
          card: mark.attrs.card,
          part,
          from: pos,
          to: pos + node.nodeSize,
        });
    }
    return false;
  });
  return found;
}

/** The highlighted word at a spot in the doc. */
export function termAt(state: EditorState, pos: number): string | null {
  const one = highlightsIn(state.doc).find(
    (item) => item.kind === "term" && pos >= item.from && pos <= item.to,
  );
  return one?.card ?? null;
}

export function termText(state: EditorState, card: string): string {
  const one = highlightsIn(state.doc).find(
    (item) => item.kind === "term" && item.card === card,
  );
  return one ? state.doc.textBetween(one.from, one.to, " ") : "";
}

/** Takes the highlight off; the text stays. Removing a word also removes its meanings. */
export function removeHighlight(
  editor: Editor,
  card: string,
  part: string | null,
) {
  const { state } = editor;
  const tr = state.tr;
  for (const one of highlightsIn(state.doc)) {
    if (one.card !== card) continue;
    if (part !== null && one.part !== part) continue;
    tr.removeMark(
      one.from,
      one.to,
      state.schema.marks[one.kind === "term" ? "studyTerm" : "studyMeaning"],
    );
  }
  editor.view.dispatch(tr);
}

const WORD = /[\p{L}\p{N}'’-]/u;
const charAt = (state: EditorState, pos: number) =>
  pos < 0 || pos >= state.doc.content.size
    ? ""
    : state.doc.textBetween(pos, pos + 1, "\n", "\n");

/** The whole word around a spot, for a tap on a phone. */
export function wordAround(state: EditorState, pos: number) {
  let [a, b] = [pos, pos];
  while (WORD.test(charAt(state, a - 1))) a--;
  while (WORD.test(charAt(state, b))) b++;
  return a === b ? null : { from: a, to: b };
}

/** The selection without the spaces at its ends, and stretched to whole words when it stops partway into one. */
export function trimmedRange(state: EditorState, from: number, to: number) {
  const text = state.doc.textBetween(from, to, "\n", " ");
  const start = text.length - text.trimStart().length;
  const end = text.length - text.trimEnd().length;
  if (start + end >= text.length) return null;
  let [a, b] = [from + start, to - end];
  while (WORD.test(charAt(state, a - 1)) && WORD.test(charAt(state, a))) a--;
  while (WORD.test(charAt(state, b)) && WORD.test(charAt(state, b - 1))) b++;
  return { from: a, to: b };
}

export function markTerm(
  tr: Transaction,
  state: EditorState,
  from: number,
  to: number,
  card: string,
) {
  return tr.addMark(from, to, state.schema.marks.studyTerm.create({ card }));
}

export function markMeaning(
  tr: Transaction,
  state: EditorState,
  from: number,
  to: number,
  card: string,
) {
  return tr.addMark(
    from,
    to,
    state.schema.marks.studyMeaning.create({ card, part: newHighlightId() }),
  );
}

/** Lines in the doc that look like "word - meaning" and have nothing highlighted yet. */
export function suggestionsIn(doc: DocNode) {
  const found: {
    block: number;
    end: number;
    term: [number, number];
    meaning: [number, number];
  }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name === "heading") return false;
    let marked = false;
    node.descendants((child) => {
      if (
        child.marks.some((mark: DocMark) => mark.type.name.startsWith("study"))
      )
        marked = true;
      return !marked;
    });
    // Offsets in the text match offsets in the doc only when the line is all text.
    let plain = true;
    node.forEach((child) => {
      if (!child.isText) plain = false;
    });
    if (marked || !plain) return false;
    const hit = suggestCard(node.textContent);
    if (hit) {
      const start = pos + 1;
      found.push({
        block: pos,
        end: start + node.content.size,
        term: [start + hit.termFrom, start + hit.termTo],
        meaning: [start + hit.meaningFrom, start + hit.meaningTo],
      });
    }
    return false;
  });
  return found;
}

export function acceptSuggestions(
  editor: Editor,
  which: ReturnType<typeof suggestionsIn>,
) {
  const { state } = editor;
  const tr = state.tr;
  for (const one of which) {
    const card = newHighlightId();
    markTerm(tr, state, one.term[0], one.term[1], card);
    markMeaning(tr, state, one.meaning[0], one.meaning[1], card);
  }
  editor.view.dispatch(tr);
}

const suggestKey = new PluginKey("flashcardSuggestions");

/** "Make this a flashcard?" at the end of the line the cursor is on, when that line looks like one. */
export const FlashcardSuggestions = Extension.create({
  name: "flashcardSuggestions",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: suggestKey,
        props: {
          decorations(state) {
            const { $head } = state.selection;
            if (!editor.isEditable) return null;
            const here = suggestionsIn(state.doc).find(
              (one) => one.block === $head.before($head.depth),
            );
            if (!here) return null;
            return DecorationSet.create(state.doc, [
              Decoration.widget(
                here.end,
                () => {
                  const button = document.createElement("button");
                  button.type = "button";
                  button.className = "make-card";
                  button.contentEditable = "false";
                  button.textContent = "Make this a flashcard?";
                  button.title =
                    "Highlight the word and its meaning on this line";
                  button.addEventListener("mousedown", (event) => {
                    event.preventDefault();
                    acceptSuggestions(editor, [here]);
                  });
                  return button;
                },
                {
                  side: 1,
                  ignoreSelection: true,
                  key: `make-${here.term.join("-")}`,
                  stopEvent: () => true,
                },
              ),
            ]);
          },
        },
      }),
    ];
  },
});
