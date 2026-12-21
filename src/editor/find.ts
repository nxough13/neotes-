import { Extension, type Editor } from "@tiptap/react";
import type { Node as DocNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { TAG } from "../lib/noteText";

type State = { query: string; index: number; matches: { from: number; to: number }[] };

const key = new PluginKey<State>("find");

/** Marks what is searched for with Ctrl+F. */
export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins() {
    return [
      new Plugin<State>({
        key,
        state: {
          init: () => ({ query: "", index: 0, matches: [] }),
          apply(tr, state) {
            const change = tr.getMeta(key) as Partial<State> | undefined;
            if (!change && !tr.docChanged) return state;
            const next = { ...state, ...change };
            const matches = findIn(tr.doc, next.query);
            return { ...next, matches, index: Math.min(next.index, Math.max(0, matches.length - 1)) };
          },
        },
        props: {
          decorations(state) {
            const { matches, index } = key.getState(state)!;
            return DecorationSet.create(
              state.doc,
              matches.map(({ from, to }, i) =>
                Decoration.inline(from, to, { class: i === index ? "found current" : "found" }),
              ),
            );
          },
        },
      }),
    ];
  },
});

export const findState = (editor: Editor) => key.getState(editor.state)!;

/** Shows match number `index`, wrapping around at both ends. */
export function find(editor: Editor, query: string, index = 0) {
  const total = findIn(editor.state.doc, query).length;
  const wrapped = total ? (index + total) % total : 0;
  editor.view.dispatch(editor.state.tr.setMeta(key, { query, index: wrapped }));
  editor.view.dom.querySelector(".found.current")?.scrollIntoView({ block: "center" });
}

function findIn(doc: DocNode, query: string) {
  const matches: State["matches"] = [];
  const wanted = query.toLowerCase();
  if (!wanted) return matches;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, "\ufffc").toLowerCase();
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
      matches.push({ from: pos + 1 + at, to: pos + 1 + at + wanted.length });
    }
    return false;
  });
  return matches;
}

/** Makes #tags stand out in the text. */
export const Tags = Extension.create({
  name: "tags",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations: ({ doc }) => {
            const found: Decoration[] = [];
            doc.descendants((node, pos) => {
              if (!node.isTextblock) return true;
              const text = node.textBetween(0, node.content.size, undefined, "\ufffc");
              for (const match of text.matchAll(TAG)) {
                const from = pos + 1 + match.index;
                found.push(Decoration.inline(from, from + match[0].length, { class: "tag" }));
              }
              return false;
            });
            return DecorationSet.create(doc, found);
          },
        },
      }),
    ];
  },
});
