import type { JSONContent } from "@tiptap/react";
import { daysText, scheduleIn, shortName } from "./schedule";
import { timeText } from "./dates";
import { websitesIn } from "./websites";
import { wordsIn } from "./words";

/** One line of a note. `checked` is only set on checklist items. */
export type Line = { text: string; checked?: boolean };

/** A reviewer line, `term :: answer`. */
export const PAIR = /^(.*\S)\s+::\s+(\S.*)$/;

export const inlineText = (node: JSONContent) =>
  (node.content ?? [])
    .map((c) => (c.type === "hardBreak" ? "\n" : (c.text ?? "")))
    .join("");

const isTextblock = (node: JSONContent) =>
  node.type === "paragraph" ||
  node.type === "heading" ||
  node.type === "codeBlock";

const withQuantity = (text: string, item: JSONContent) =>
  item.attrs?.quantity ? `${text} (${item.attrs.quantity})` : text;

/** The note's non-empty lines, without formatting. */
export function noteLines(content: JSONContent | null): Line[] {
  const lines: Line[] = [];
  const visit = (node: JSONContent, item?: JSONContent) => {
    if (node.type === "website") {
      const { title, note } = node.attrs!;
      lines.push({ text: note ? `${title}: ${note}` : title });
    } else if (node.type === "word") {
      const { term, meaning } = node.attrs!;
      lines.push({ text: meaning ? `${term}: ${meaning}` : term });
    } else if (node.type === "schedule") {
      lines.push(
        ...scheduleLines({ type: "doc", content: [node] }).map((text) => ({
          text,
        })),
      );
    } else if (node.type === "vault") {
      // Shown by the tile itself, which knows the count of synced ones too.
    } else if (node.type === "taskItem") {
      // Only the item's own first line has the checkbox; sub-tasks bring their own.
      const [first, ...rest] = node.content ?? [];
      if (first) visit(first, node);
      rest.forEach((child) => visit(child));
    } else if (isTextblock(node)) {
      const parts = inlineText(node)
        .split("\n")
        .filter((part) => part.trim());
      parts.forEach((text, index) => {
        if (item && index === 0) {
          lines.push({
            text: withQuantity(text, item),
            checked: Boolean(item.attrs?.checked),
          });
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

/** "BIOL Biology 101: Mon, Wed, 8:00 AM to 9:30 AM, Rm 204", one line for each class. */
function scheduleLines(content: JSONContent): string[] {
  return scheduleIn(content).lessons.map((lesson) => {
    const when = `${daysText(lesson.days)}, ${timeText(lesson.start)} to ${timeText(lesson.end)}`;
    const extra = [lesson.room, lesson.teacher, lesson.mode]
      .filter(Boolean)
      .join(", ");
    return `${shortName(lesson)} ${lesson.subject}: ${when}${extra ? `, ${extra}` : ""}`;
  });
}

export function countWords(content: JSONContent | null): number {
  return noteLines(content).reduce(
    (total, line) => total + line.text.split(/\s+/).filter(Boolean).length,
    0,
  );
}

export function countTasks(content: JSONContent | null) {
  const tasks = noteLines(content).filter((line) => line.checked !== undefined);
  return {
    total: tasks.length,
    done: tasks.filter((task) => task.checked).length,
  };
}

export const countPairs = (content: JSONContent | null) =>
  noteLines(content).filter((line) => PAIR.test(line.text)).length;

/** `#word`, but not `#1` or `page#top`. */
export const TAG = /(?<=^|\s)#(?=[^\s#]*\p{L})[\p{L}\p{N}_-]+/gu;

export function findTags(title: string, content: JSONContent | null): string[] {
  const websites = websitesIn(content);
  // The names of web pages are not written by the person, so a # in those means nothing.
  const lines = [
    title,
    ...(websites.length ? [] : noteLines(content).map((line) => line.text)),
  ];
  const tags = lines
    .flatMap((line) => line.match(TAG) ?? [])
    .map((tag) => tag.slice(1).toLowerCase());
  const words = wordsIn(content);
  return [
    ...new Set([
      ...tags,
      ...websites.flatMap((website) => website.tags),
      ...words.flatMap((word) => word.tags),
    ]),
  ].sort();
}

/**
 * - `prompt`: for pasting into an AI chat. Headings nothing was written under are left out.
 * - `txt`: no symbols except checkboxes and bullets.
 * - `md`: Markdown, with bold and other formatting.
 */
export type TextFormat = "prompt" | "txt" | "md";

export function toText(
  content: JSONContent | null,
  format: TextFormat = "prompt",
): string {
  const inline = format === "md" ? inlineMarkdown : inlineText;
  const out: string[] = [];

  const visit = (node: JSONContent, indent: string) => {
    switch (node.type) {
      case "bulletList":
      case "orderedList":
      case "taskList":
        node.content?.forEach((item, index) => {
          const mark =
            node.type === "taskList"
              ? `${format === "txt" ? "" : "- "}[${item.attrs?.checked ? "x" : " "}] `
              : node.type === "orderedList"
                ? `${(node.attrs?.start ?? 1) + index}. `
                : "- ";
          const [first, ...rest] = item.content ?? [];
          if (first && inlineText(first).trim()) {
            out.push(indent + mark + withQuantity(inline(first), item));
          }
          rest.forEach((child) => visit(child, `${indent}  `));
        });
        if (format === "md" && !indent) out.push("");
        break;
      case "website": {
        const { title, url, note, tags } = node.attrs!;
        const link =
          format === "md"
            ? `- [${title.replace(/[\\[\]]/g, "\\$&")}](<${url}>)`
            : `${title}\n${url}`;
        const about = [note, ...tags.map((tag: string) => `#${tag}`)]
          .filter(Boolean)
          .join(" ");
        const between = format === "md" ? ": " : "\n";
        out.push(
          link + (about && between + about),
          ...(format === "md" ? [] : [""]),
        );
        break;
      }
      case "word": {
        const { term, meaning, example, tags } = node.attrs!;
        const about = [
          meaning,
          example && `"${example}"`,
          ...tags.map((tag: string) => `#${tag}`),
        ]
          .filter(Boolean)
          .join(" ");
        out.push(
          format === "md"
            ? `- **${term}**${about ? `: ${about}` : ""}`
            : `${term}${about ? `: ${about}` : ""}`,
        );
        break;
      }
      case "schedule":
        out.push(
          ...scheduleLines({ type: "doc", content: [node] }).map((text) =>
            format === "md" ? `- ${text}` : text,
          ),
        );
        break;
      case "heading": {
        const mark =
          format === "txt" ? "" : `${"#".repeat(node.attrs?.level ?? 2)} `;
        out.push("", mark + inline(node));
        break;
      }
      default:
        if (isTextblock(node)) {
          out.push(
            ...inline(node)
              .split("\n")
              .map((line) => indent + line),
          );
          // Markdown joins lines that have no empty line between them.
          if (format === "md" && !indent) out.push("");
        } else {
          node.content?.forEach((child) => visit(child, indent));
        }
    }
  };

  const blocks = content?.content ?? [];
  blocks.forEach((block, index) => {
    if (format === "prompt" && block.type === "heading") {
      const next = blocks.findIndex(
        (other, i) => i > index && other.type === "heading",
      );
      const under = blocks.slice(index + 1, next < 0 ? undefined : next);
      if (noteLines({ type: "doc", content: under }).length === 0) return;
    }
    visit(block, "");
  });
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const markdownMarks: Record<string, [string, string]> = {
  code: ["`", "`"],
  bold: ["**", "**"],
  italic: ["*", "*"],
  strike: ["~~", "~~"],
  underline: ["<u>", "</u>"],
  highlight: ["<mark>", "</mark>"],
};

function inlineMarkdown(node: JSONContent): string {
  return (node.content ?? [])
    .map((part) => {
      if (part.type === "hardBreak") return "  \n";
      const isCode = part.marks?.some((mark) => mark.type === "code");
      const text = part.text ?? "";
      // Marks must touch the words, so spaces at the ends stay outside.
      const [, before, words, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!;
      if (!words) return text;
      let result = isCode ? words : words.replace(/[\\*`~<]/g, "\\$&");
      for (const mark of part.marks ?? []) {
        const [open, close] = markdownMarks[mark.type] ?? ["", ""];
        result = open + result + close;
      }
      return before + result + after;
    })
    .join("");
}
