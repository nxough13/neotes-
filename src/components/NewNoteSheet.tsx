import { useState } from "react";
import type { JSONContent } from "@tiptap/react";
import { motion, useReducedMotion } from "motion/react";
import { noteTypes, type NoteType } from "../lib/noteTypes";
import { sectionHints, templates, type Template } from "../lib/templates";
import { makeSynced, newAccount, startVault } from "../lib/vault";
import { AccountPicker } from "./AccountPicker";
import { NewSchedule } from "./NewSchedule";
import { wordsDoc, WORDS_TITLE } from "../lib/words";
import { scheduleDoc } from "../lib/schedule";
import { Sheet } from "./Sheet";
import { Pencil } from "lucide-react";
import type { Note } from "../lib/db";
import { startFrom, templatesOf } from "../lib/userTemplates";

type TemplateType = keyof typeof templates;
type NewType = TemplateType | "password" | "word";

const newTypes: NewType[] = [
  "note",
  "todo",
  "grocery",
  "prompt",
  "reviewer",
  "word",
  "password",
  "website",
  "schedule",
  "blank",
];

export type NewNote = Pick<Template, "title" | "content"> & {
  deviceOnly?: boolean;
};

type Props = {
  onCreate: (type: NoteType, start: NewNote) => void;
  onClose: () => void;
  /** Every neote, for the templates the person saved. */
  notes: Note[];
  onEditTemplate: (id: string) => void;
};

/** The "+" flow: pick a type, then a template. */
export function NewNoteSheet({
  onCreate,
  onClose,
  notes,
  onEditTemplate,
}: Props) {
  const [type, setType] = useState<NewType | null>(null);
  const reduced = useReducedMotion();

  const pick = (type: NewType) => {
    if (type === "word")
      return onCreate("word", { title: WORDS_TITLE, content: wordsDoc([]) });
    if (
      type !== "password" &&
      type !== "schedule" &&
      templates[type].length === 1 &&
      templatesOf(notes, type).length === 0
    )
      onCreate(type, templates[type][0]);
    else setType(type);
  };

  return (
    <Sheet
      title={
        type === "password"
          ? "New Passwords neote"
          : type === "schedule"
            ? "New Schedule neote"
            : type
              ? `Pick a ${noteTypes[type].label.toLowerCase()} template`
              : "What are you making?"
      }
      onBack={type ? () => setType(null) : undefined}
      onClose={onClose}
    >
      {type === "schedule" ? (
        <NewSchedule
          onCreate={(title, schedule) =>
            onCreate("schedule", { title, content: scheduleDoc(schedule) })
          }
        />
      ) : type === "password" ? (
        <AccountPicker
          onCreate={async (names, pin) =>
            pin
              ? onCreate("password", {
                  title: "Synced passwords",
                  content: await makeSynced(names.map(newAccount), pin),
                })
              : onCreate("password", {
                  title: "My accounts",
                  content: startVault(names),
                  deviceOnly: true,
                })
          }
        />
      ) : type && type !== "word" ? (
        <>
          <ul key={type} className="grid grid-cols-2 gap-3">
            {templates[type].map((template, index) => (
              <motion.li
                key={template.name}
                initial={{ transform: "translateX(48px)", opacity: 0 }}
                animate={{ transform: "translateX(0px)", opacity: 1 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { delay: index * 0.04, duration: 0.2 }
                }
              >
                <button
                  type="button"
                  autoFocus={index === 0}
                  onClick={() => onCreate(type, template)}
                  className={`flex size-full flex-col tile rounded-tile border-2 border-ink p-2.5 text-left text-on-type ${noteTypes[type].color}`}
                >
                  <Preview content={template.content} />
                  <span className="mt-2 font-display leading-tight font-bold">
                    {template.name}
                  </span>
                  <span className="text-sm leading-snug">
                    {template.description}
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
          {templatesOf(notes, type).length > 0 && (
            <>
              <h3 className="mt-4 mb-2 font-display font-bold">
                Your templates
              </h3>
              <ul className="grid grid-cols-2 gap-3">
                {templatesOf(notes, type).map((template) => (
                  <li key={template.id} className="relative">
                    <button
                      type="button"
                      onClick={() => onCreate(type, startFrom(template))}
                      className={`flex size-full flex-col tile rounded-tile border-2 border-ink p-2.5 text-left text-on-type ${noteTypes[type].color}`}
                    >
                      <Preview content={template.content} />
                      <span className="mt-2 pr-8 font-display leading-tight font-bold break-words">
                        {template.title || "Untitled template"}
                      </span>
                      <span className="text-sm leading-snug">
                        Your template
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit, rename or delete ${template.title || "this template"}`}
                      title="Edit, rename or delete"
                      onClick={() => onEditTemplate(template.id)}
                      className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-button border-2 border-on-type bg-blank text-on-type"
                    >
                      <Pencil size={14} strokeWidth={2.6} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {newTypes.map((option, index) => (
            <li key={option}>
              <button
                type="button"
                autoFocus={index === 0}
                onClick={() => pick(option)}
                className={`flex size-full flex-col tile rounded-tile border-2 border-ink p-2.5 text-left text-on-type ${noteTypes[option].color}`}
              >
                <span className="block font-display font-bold">
                  {noteTypes[option].label}
                </span>
                <span className="block text-sm leading-snug">
                  {noteTypes[option].hint}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** A tiny page showing the template's first lines. */
function Preview({ content }: { content: JSONContent | null }) {
  const blocks = content?.content ?? [
    { type: "paragraph" },
    { type: "paragraph" },
  ];
  return (
    <span
      aria-hidden
      className="flex h-20 w-full flex-col gap-1.5 overflow-hidden rounded-chip border-2 border-on-type bg-white p-2 text-[11px] leading-none"
    >
      {blocks.slice(0, 5).map((block, index) => {
        if (block.type === "heading") {
          return (
            <b key={index} className="shrink-0 truncate leading-tight">
              {block.content?.[0].text}
            </b>
          );
        }
        const hint = sectionHints[blocks[index - 1]?.content?.[0]?.text ?? ""];
        return (
          <span key={index} className="flex shrink-0 items-center gap-1.5">
            {block.type === "taskList" && (
              <span className="size-2.5 shrink-0 rounded-[3px] border-[1.5px] border-on-type" />
            )}
            {hint ? (
              <span className="truncate leading-tight">{hint}</span>
            ) : (
              <span className="h-1 w-3/5 rounded-full bg-on-type/25" />
            )}
          </span>
        );
      })}
    </span>
  );
}
