/** Colors come from docs/designs.md; class names are written out so Tailwind finds them. */
export const noteTypes = {
  note: { label: "Note", color: "bg-notes" },
  todo: { label: "To-do", color: "bg-todo" },
  grocery: { label: "Grocery", color: "bg-todo" },
  word: { label: "Words", color: "bg-words" },
  reviewer: { label: "Reviewer", color: "bg-reviewer" },
  prompt: { label: "Prompt", color: "bg-prompt" },
  blank: { label: "Blank", color: "bg-blank" },
} as const;

export type NoteType = keyof typeof noteTypes;
