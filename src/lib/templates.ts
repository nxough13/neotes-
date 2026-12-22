import type { JSONContent } from "@tiptap/react";
import type { NoteType } from "./noteTypes";

export type Template = {
  name: string;
  description: string;
  title?: string;
  content: JSONContent | null;
};

const heading = (text: string): JSONContent => ({
  type: "heading",
  attrs: { level: 2 },
  content: [{ type: "text", text }],
});
const line: JSONContent = { type: "paragraph" };
const checklist: JSONContent = {
  type: "taskList",
  content: [{ type: "taskItem", attrs: { checked: false }, content: [line] }],
};
const page = (...content: JSONContent[]): JSONContent => ({
  type: "doc",
  content,
});
const sections = (body: JSONContent, ...names: string[]) =>
  page(...names.flatMap((name) => [heading(name), body]));

/** Grey text shown under these headings until something is typed. */
export const sectionHints: Record<string, string> = {
  Role: "Who should the AI act as?",
  Task: "What do you want it to do?",
  Context: "What does it need to know?",
  Format: "How should the answer look?",
};

/** A type with one template skips the picker. */
export const templates: Record<
  Exclude<NoteType, "word" | "password">,
  Template[]
> = {
  note: [
    {
      name: "Empty note",
      description: "Just a title and a page",
      content: null,
    },
    {
      name: "Class notes",
      description: "Key points, details and questions",
      content: sections(line, "Key points", "Details", "Questions"),
    },
    {
      name: "Meeting notes",
      description: "What was said and what to do next",
      content: page(heading("Notes"), line, heading("To do next"), checklist),
    },
  ],
  todo: [
    {
      name: "Plain checklist",
      description: "One list of things to do",
      content: page(checklist),
    },
    {
      name: "Day plan",
      description: "Morning, afternoon and evening",
      content: sections(checklist, "Morning", "Afternoon", "Evening"),
    },
  ],
  grocery: [
    {
      name: "Simple list",
      description: "Items with quantities",
      title: "Groceries",
      content: page(checklist),
    },
    {
      name: "By store section",
      description: "Items grouped by aisle",
      title: "Groceries",
      content: sections(
        checklist,
        "Fruits and vegetables",
        "Meat and fish",
        "Pantry",
        "Household",
      ),
    },
  ],
  prompt: [
    {
      name: "Free draft",
      description: "An empty page for your prompt",
      content: null,
    },
    {
      name: "Structured prompt",
      description: "Role, task, context and format",
      content: sections(line, "Role", "Task", "Context", "Format"),
    },
  ],
  reviewer: [
    {
      name: "Terms and answers",
      description: "Write freely, then highlight words and meanings",
      content: null,
    },
    {
      name: "By topic",
      description: "Terms grouped under topics",
      content: sections(line, "Topic 1", "Topic 2"),
    },
  ],
  website: [
    {
      name: "Saved links",
      description: "Links with a short note",
      title: "Saved links",
      content: null,
    },
  ],
  schedule: [
    {
      name: "Class schedule",
      description: "Classes every week",
      title: "1st Sem classes",
      content: null,
    },
  ],
  blank: [{ name: "Blank", description: "An empty page", content: null }],
};
