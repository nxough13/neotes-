import type { JSONContent } from "@tiptap/react";

const TITLE_LIMIT = 60;

/** A thought as a new Note: the first line is its title when it is short enough. */
export function captureToNote(text: string): {
  title: string;
  content: JSONContent;
} {
  const lines = text.split("\n").map((line) => line.trimEnd());
  const first = lines[0].trim();
  const titled = first.length <= TITLE_LIMIT;
  const body = (titled ? lines.slice(1) : lines).filter(
    (line, index, all) => line || index < all.length - 1,
  );
  return {
    title: titled ? first : "",
    content: {
      type: "doc",
      content: (body.length ? body : [""]).map((line) =>
        line
          ? { type: "paragraph", content: [{ type: "text", text: line }] }
          : { type: "paragraph" },
      ),
    },
  };
}

/** The neote quick captures go to unless another one is picked. */
export const QUICK_TITLE = "Quick capture";

const paragraphs = (text: string): JSONContent[] =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter(Boolean)
    .map((line) => ({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    }));

/**
 * Adds a capture at the end of a page: as a new to-do in a checklist, otherwise as a new point
 * in a list, so captures stay apart from each other and easy to move later.
 */
export function appendCapture(
  content: JSONContent | null,
  text: string,
  asTask: boolean,
): JSONContent {
  const blocks = [...(content?.content ?? [])];
  // A brand-new page has only an empty line, which the list takes the place of.
  while (
    blocks.length &&
    blocks.at(-1)!.type === "paragraph" &&
    !blocks.at(-1)!.content?.length
  )
    blocks.pop();
  const listType = asTask ? "taskList" : "bulletList";
  const item: JSONContent = asTask
    ? { type: "taskItem", attrs: { checked: false }, content: paragraphs(text) }
    : { type: "listItem", content: paragraphs(text) };
  const last = blocks.at(-1);
  if (last?.type === listType)
    blocks[blocks.length - 1] = {
      ...last,
      content: [...(last.content ?? []), item],
    };
  else blocks.push({ type: listType, content: [item] });
  return { ...(content ?? { type: "doc" }), type: "doc", content: blocks };
}
