import type { JSONContent } from "@tiptap/react";

/** One line of a note. `checked` is only set on checklist items. */
export type Line = { text: string; checked?: boolean };

/** The note's non-empty lines, without formatting. */
export function noteLines(content: JSONContent | null): Line[] {
  const lines: Line[] = [];
  const visit = (node: JSONContent, checked?: boolean) => {
    if (node.type === "taskItem") {
      // Only the item's own first line has the checkbox; sub-tasks bring their own.
      const [first, ...rest] = node.content ?? [];
      if (first) visit(first, Boolean(node.attrs?.checked));
      rest.forEach((child) => visit(child));
    } else if (node.content?.some((child) => child.type === "text" || child.type === "hardBreak")) {
      const text = node.content.map((c) => (c.type === "hardBreak" ? "\n" : (c.text ?? ""))).join("");
      for (const part of text.split("\n")) {
        if (part.trim()) lines.push(checked === undefined ? { text: part } : { text: part, checked });
      }
    } else {
      node.content?.forEach((child) => visit(child));
    }
  };
  if (content) visit(content);
  return lines;
}

export function countWords(content: JSONContent | null): number {
  return noteLines(content).reduce(
    (total, line) => total + line.text.split(/\s+/).filter(Boolean).length,
    0,
  );
}
