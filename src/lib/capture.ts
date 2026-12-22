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
