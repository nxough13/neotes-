import type { Extensions } from "@tiptap/react";
import { Highlight } from "@tiptap/extension-highlight";
import { TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import type { NoteType } from "../lib/noteTypes";
import { sectionHints } from "../lib/templates";
import { AddedTo } from "./captureLines";
import { ChecklistItem, DoneLast } from "./checklist";
import { Find, Tags } from "./find";
import { KeepCursor } from "./keepCursor";
import { Reviewer } from "./reviewer";
import { SectionTab } from "./sectionTab";
import { FlashcardSuggestions, StudyMeaning, StudyTerm } from "./studyMarks";

const emptyHints: Partial<Record<NoteType, string>> = {
  prompt: "Write your prompt",
  reviewer: "Write your notes, then use the Highlighter to mark words and their meanings",
};

/** `focusTitle` runs on Shift+Tab in the first section, `onPlan` on an item's clock button. */
export function extensionsFor(
  type: NoteType,
  focusTitle = () => {},
  onPlan: (pos: number) => void = () => {},
): Extensions {
  return [
    StarterKit.configure({ link: false, trailingNode: false }),
    Highlight,
    StudyTerm,
    StudyMeaning,
    AddedTo,
    TaskList,
    ChecklistItem.configure({ nested: true, onPlan }),
    Placeholder.configure({
      showOnlyCurrent: false,
      includeChildren: true,
      placeholder: ({ editor, pos }) => {
        const { doc } = editor.state;
        if (pos > doc.content.size) return "";
        const $pos = doc.resolve(pos);
        const above = $pos.nodeBefore;
        if (type === "prompt" && above?.type.name === "heading") {
          return sectionHints[above.textContent] ?? "";
        }
        const untouched = doc.textContent === "";
        if ($pos.parent.type.name === "taskItem") return untouched ? "Add an item" : "";
        return untouched && pos === 0 ? (emptyHints[type] ?? "Start writing") : "";
      },
    }),
    KeepCursor,
    Find,
    Tags,
    SectionTab.configure({ onBeforeFirst: focusTitle }),
    ...(type === "todo" || type === "grocery" ? [DoneLast] : []),
    ...(type === "reviewer" ? [Reviewer, FlashcardSuggestions] : []),
  ];
}
