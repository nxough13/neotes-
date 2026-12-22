/** Colors come from docs/designs.md; class names are written out so Tailwind finds them. */
export const noteTypes = {
  note: { label: "Note", hint: "Anything on your mind", color: "bg-notes" },
  todo: { label: "To-do", hint: "Things to get done", color: "bg-todo" },
  grocery: {
    label: "Grocery",
    hint: "What to buy, and how much",
    color: "bg-todo",
  },
  word: { label: "Words", hint: "Meanings you looked up", color: "bg-words" },
  reviewer: {
    label: "Reviewer",
    hint: "Terms and answers to study",
    color: "bg-reviewer",
  },
  prompt: { label: "Prompt", hint: "Drafts for AI chats", color: "bg-prompt" },
  password: {
    label: "Passwords",
    hint: "Accounts behind a PIN",
    color: "bg-password",
  },
  website: {
    label: "Websites",
    hint: "Links worth keeping",
    color: "bg-website",
  },
  schedule: {
    label: "Schedule",
    hint: "Classes or shifts every week",
    color: "bg-schedule",
  },
  blank: { label: "Blank", hint: "An empty page", color: "bg-blank" },
} as const;

export type NoteType = keyof typeof noteTypes;

/** The eight colors a note can be given instead of its type's own. */
export const noteColors = {
  yellow: "bg-todo",
  orange: "bg-orange",
  coral: "bg-prompt",
  pink: "bg-pink",
  lilac: "bg-notes",
  blue: "bg-words",
  green: "bg-reviewer",
  white: "bg-blank",
} as const;

export type NoteColor = keyof typeof noteColors;

export const colorOf = (note: { type: NoteType; color: NoteColor | null }) =>
  note.color ? noteColors[note.color] : noteTypes[note.type].color;
