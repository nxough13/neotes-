import { Extension, Mark, mergeAttributes, type Editor } from "@tiptap/react";
import type { Node as DocNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** Text in the Quick capture page that was added to another neote. */
export const AddedTo = Mark.create({
  name: "addedTo",
  inclusive: false,
  addAttributes: () => ({
    note: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-added-to"),
      renderHTML: (attrs) => ({ "data-added-to": attrs.note }),
    },
    title: {
      default: "",
      parseHTML: (element) => element.getAttribute("data-added-title"),
      renderHTML: (attrs) => ({ "data-added-title": attrs.title }),
    },
  }),
  parseHTML: () => [{ tag: "span[data-added-to]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes, { class: "added-to" }),
    0,
  ],
});

export type Line = { from: number; to: number; text: string };

/** Marks a part of the page as added to a neote. */
export function markAdded(
  editor: Editor,
  { from, to }: { from: number; to: number },
  note: string,
  title: string,
) {
  const { state } = editor;
  editor.view.dispatch(
    state.tr.addMark(
      from,
      to,
      state.schema.marks.addedTo.create({ note, title }),
    ),
  );
}

export const isAdded = (doc: DocNode, from: number, to: number) => {
  let all = true;
  let any = false;
  doc.nodesBetween(from, to, (node) => {
    if (!node.isText || !node.text?.trim()) return;
    if (node.marks.some((mark) => mark.type.name === "addedTo")) any = true;
    else all = false;
  });
  return any && all;
};

/**
 * Takes a part of the page out. A line, or list point, that ends up empty goes with it.
 */
export function removeFromPage(editor: Editor, { from, to }: Line) {
  const { state } = editor;
  const $from = state.doc.resolve(from);
  const block = $from.parent;
  const whole =
    block.isTextblock && from <= $from.start() && to === $from.end();
  const tr = state.tr;
  if (whole) {
    // A list point holding only this line goes as a whole.
    const depth =
      $from.depth > 1 &&
      ["listItem", "taskItem"].includes(
        $from.node($from.depth - 1).type.name,
      ) &&
      $from.node($from.depth - 1).childCount === 1
        ? $from.depth - 1
        : $from.depth;
    tr.deleteRange($from.before(depth), $from.after(depth));
  } else tr.deleteRange(from, to);
  editor.view.dispatch(tr);
}

const linesKey = new PluginKey("captureLines");

/**
 * "Add to a neote?" at the end of the line the cursor is on, like the Reviewer's "Make this a
 * flashcard?". On a line that was added already it offers to take the line out instead.
 */
export const CaptureLines = Extension.create<{
  onAdd: (line: Line) => void;
  onRemove: (line: Line) => void;
}>({
  name: "captureLines",
  addOptions: () => ({ onAdd: () => {}, onRemove: () => {} }),
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin({
        key: linesKey,
        props: {
          decorations(state) {
            const { selection } = state;
            if (!editor.isEditable || !selection.empty) return null;
            const { $head } = selection;
            const block = $head.parent;
            if (!block.isTextblock || !block.textContent.trim()) return null;
            const line: Line = {
              from: $head.start(),
              to: $head.end(),
              text: block.textContent.trim(),
            };
            const added = isAdded(state.doc, line.from, line.to);
            return DecorationSet.create(state.doc, [
              Decoration.widget(
                line.to,
                () => {
                  const button = document.createElement("button");
                  button.type = "button";
                  button.className = "make-card";
                  button.contentEditable = "false";
                  button.textContent = added
                    ? "Remove from here?"
                    : "Add to a neote?";
                  button.title = added
                    ? "It is in the other neote already"
                    : "Add this line to one of your neotes";
                  button.addEventListener("mousedown", (event) => {
                    event.preventDefault();
                    (added ? options.onRemove : options.onAdd)(line);
                  });
                  return button;
                },
                {
                  side: 1,
                  ignoreSelection: true,
                  key: `line-${line.from}-${added}`,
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
