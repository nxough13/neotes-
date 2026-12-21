import type { JSONContent } from "@tiptap/react";

/** One line of a note. `checked` is only set on checklist items. */
export type Line = { text: string; checked?: boolean };

/** A reviewer line, `term :: answer`. */
export const PAIR = /^(.*\S)\s+::\s+(\S.*)$/;

const inlineText = (node: JSONContent) =>
  (node.content ?? []).map((c) => (c.type === "hardBreak" ? "\n" : (c.text ?? ""))).join("");

const isTextblock = (node: JSONContent) =>
  node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock";

const withQuantity = (text: string, item: JSONContent) =>
  item.attrs?.quantity ? `${text} (${item.attrs.quantity})` : text;

/** The note's non-empty lines, without formatting. */
export function noteLines(content: JSONContent | null): Line[] {
  const lines: Line[] = [];
  const visit = (node: JSONContent, item?: JSONContent) => {
    if (node.type === "taskItem") {
      // Only the item's own first line has the checkbox; sub-tasks bring their own.
      const [first, ...rest] = node.content ?? [];
      if (first) visit(first, node);
      rest.forEach((child) => visit(child));
    } else if (isTextblock(node)) {
      const parts = inlineText(node).split("\n").filter((part) => part.trim());
      parts.forEach((text, index) => {
        if (item && index === 0) {
          lines.push({ text: withQuantity(text, item), checked: Boolean(item.attrs?.checked) });
        } else {
          lines.push({ text });
        }
      });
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

export function countTasks(content: JSONContent | null) {
  const tasks = noteLines(content).filter((line) => line.checked !== undefined);
  return { total: tasks.length, done: tasks.filter((task) => task.checked).length };
}

export const countPairs = (content: JSONContent | null) =>
  noteLines(content).filter((line) => PAIR.test(line.text)).length;

/** Plain text for pasting elsewhere. Headings nothing was written under are left out. */
export function toText(content: JSONContent | null): string {
  const out: string[] = [];
  const visit = (node: JSONContent, indent: string) => {
    switch (node.type) {
      case "bulletList":
      case "orderedList":
      case "taskList":
        node.content?.forEach((item, index) => {
          const mark =
            node.type === "taskList"
              ? `- [${item.attrs?.checked ? "x" : " "}] `
              : node.type === "orderedList"
                ? `${(node.attrs?.start ?? 1) + index}. `
                : "- ";
          const [first, ...rest] = item.content ?? [];
          if (first) {
            const text = inlineText(first);
            if (text.trim()) out.push(indent + mark + withQuantity(text, item));
          }
          rest.forEach((child) => visit(child, `${indent}  `));
        });
        break;
      case "heading":
        out.push(`\n${"#".repeat(node.attrs?.level ?? 2)} ${inlineText(node)}`);
        break;
      default:
        if (isTextblock(node)) out.push(indent + inlineText(node));
        else node.content?.forEach((child) => visit(child, indent));
    }
  };

  const blocks = content?.content ?? [];
  blocks.forEach((block, index) => {
    if (block.type === "heading") {
      const next = blocks.findIndex((other, i) => i > index && other.type === "heading");
      const under = blocks.slice(index + 1, next < 0 ? undefined : next);
      if (noteLines({ type: "doc", content: under }).length === 0) return;
    }
    visit(block, "");
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
