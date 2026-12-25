import type { JSONContent } from "@tiptap/react";

/**
 * What is being typed on the empty notebook page, until the new neote made from it is on screen.
 * Making one takes a moment, and what is typed meanwhile must not get lost.
 */
let draft: { id: string | null; text: string } | null = null;

export const keepDraft = (text: string) => {
  draft = { id: draft?.id ?? null, text };
};
/** The neote the draft goes into. */
export const placeDraft = (id: string) => {
  if (draft) draft.id = id;
};
export const dropDraft = () => {
  draft = null;
};
export const hasDraft = (id: string) => draft?.id === id;

/** The draft for this neote, once. */
export function takeDraft(id: string): string | null {
  if (!draft || draft.id !== id) return null;
  const { text } = draft;
  draft = null;
  return text;
}

/** Every line becomes a line of the neote. */
export const pageOf = (text: string): JSONContent => ({
  type: "doc",
  content: text.split(/\r?\n/).map((line) => ({
    type: "paragraph",
    ...(line && { content: [{ type: "text", text: line }] }),
  })),
});
