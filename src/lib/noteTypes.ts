/** Colors come from docs/designs.md; class names are written out so Tailwind finds them. */
export const noteTypes = {
  note: { label: "Note", hint: "Anything on your mind", color: "bg-notes" },
  todo: { label: "To-do", hint: "Things to get done", color: "bg-todo" },
  grocery: { label: "Grocery", hint: "What to buy, and how much", color: "bg-todo" },
  word: { label: "Words", hint: "Meanings you looked up", color: "bg-words" },
  reviewer: { label: "Reviewer", hint: "Terms and answers to study", color: "bg-reviewer" },
  prompt: { label: "Prompt", hint: "Drafts for AI chats", color: "bg-prompt" },
  blank: { label: "Blank", hint: "An empty page", color: "bg-blank" },
} as const;

export type NoteType = keyof typeof noteTypes;
