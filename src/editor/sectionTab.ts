import { Extension } from "@tiptap/react";
import type { EditorState } from "@tiptap/pm/state";

/**
 * Tab moves to the line under the next heading, Shift+Tab to the one before, so a template can
 * be filled in like a form. Tab never leaves the note by accident; Escape leaves it on purpose.
 */
export const SectionTab = Extension.create<{ onBeforeFirst: () => void }>({
  name: "sectionTab",
  // After the lists, which use Tab for sub-items.
  priority: 50,
  addOptions: () => ({ onBeforeFirst: () => {} }),
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const { editor } = this;
        const target = nextSection(editor.state, 1);
        if (target !== null) return editor.commands.focus(target);
        // A plain note has nowhere to jump to, so Tab types a tab, like Notepad.
        const { $from } = editor.state.selection;
        if ($from.depth === 1 && sectionLines(editor.state).length === 0) {
          editor.commands.insertContent("\t");
        }
        return true;
      },
      "Shift-Tab": () => {
        const target = nextSection(this.editor.state, -1);
        if (target !== null) return this.editor.commands.focus(target);
        this.options.onBeforeFirst();
        return true;
      },
      Escape: () => this.editor.commands.blur(),
    };
  },
});

/** Where to put the cursor for the next or previous section, or null if there is none. */
export function nextSection(state: EditorState, direction: 1 | -1): number | null {
  const { head } = state.selection;
  const lines = sectionLines(state);
  const line =
    direction === 1
      ? lines.find(({ start }) => start > head)
      : lines.filter(({ end }) => end < head).pop();
  return line?.end ?? null;
}

/** The first line under each heading, or the heading itself when nothing is under it. */
function sectionLines({ doc }: EditorState) {
  const lines: { start: number; end: number }[] = [];
  let heading: { start: number; end: number } | null = null;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const line = { start: pos + 1, end: pos + 1 + node.content.size };
    const isHeading = node.type.name === "heading";
    if (heading) lines.push(isHeading ? heading : line);
    heading = isHeading ? line : null;
    return false;
  });
  if (heading) lines.push(heading);
  return lines;
}
