import { Extension, type Editor } from "@tiptap/react";
import type { Node as DocNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { PAIR } from "../lib/noteText";
import { highlightsIn } from "./studyMarks";

type State = {
  hidden: boolean;
  /** Where the answers that were clicked open start. */
  shown: number[];
};
type Action = { hidden: boolean } | { toggle: number };

const key = new PluginKey<State>("reviewer");

/** Styles `term :: answer` lines, and can cover the answers for self-testing. */
export const Reviewer = Extension.create({
  name: "reviewer",
  addProseMirrorPlugins() {
    return [
      new Plugin<State>({
        key,
        state: {
          init: () => ({ hidden: false, shown: [] }),
          apply(tr, state) {
            const action = tr.getMeta(key) as Action | undefined;
            const shown = tr.docChanged
              ? state.shown.map((pos) => tr.mapping.map(pos))
              : state.shown;
            if (!action) return { ...state, shown };
            if ("hidden" in action) return { hidden: action.hidden, shown: [] };
            return {
              ...state,
              shown: shown.includes(action.toggle)
                ? shown.filter((pos) => pos !== action.toggle)
                : [...shown, action.toggle],
            };
          },
        },
        props: {
          decorations(state) {
            const { hidden, shown } = key.getState(state)!;
            return DecorationSet.create(state.doc, [
              ...answers(state.doc).flatMap(({ line, from, to }) => [
                Decoration.inline(line, from, { class: "term" }),
                Decoration.inline(from, to, {
                  class:
                    hidden && !shown.includes(from)
                      ? "answer covered"
                      : "answer",
                }),
              ]),
              // Highlighted meanings are covered too.
              ...(hidden ? meanings(state.doc) : [])
                .filter(({ from }) => !shown.includes(from))
                .map(({ from, to }) =>
                  Decoration.inline(from, to, { class: "covered" }),
                ),
            ]);
          },
          handleClick(view, pos) {
            if (!key.getState(view.state)?.hidden) return false;
            const answer = [
              ...answers(view.state.doc),
              ...meanings(view.state.doc),
            ].find(({ from, to }) => pos >= from && pos <= to);
            if (!answer) return false;
            view.dispatch(
              view.state.tr.setMeta(key, {
                toggle: answer.from,
              } satisfies Action),
            );
            return true;
          },
        },
      }),
    ];
  },
});

export const answersHidden = (editor: Editor) =>
  key.getState(editor.state)?.hidden ?? false;

export const hideAnswers = (editor: Editor, hidden: boolean) =>
  editor.view.dispatch(
    editor.state.tr.setMeta(key, { hidden } satisfies Action),
  );

const meanings = (doc: DocNode) =>
  highlightsIn(doc).filter((one) => one.kind === "meaning");

function answers(doc: DocNode) {
  const found: { line: number; from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, "\ufffc");
    const match = PAIR.exec(text);
    if (match) {
      const line = pos + 1;
      found.push({
        line,
        from: line + text.length - match[2].length,
        to: line + text.length,
      });
    }
    return false;
  });
  return found;
}
