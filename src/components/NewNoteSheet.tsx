import { useEffect, useState } from "react";
import type { JSONContent } from "@tiptap/react";
import { ArrowLeft, X } from "lucide-react";
import { motion } from "motion/react";
import { noteTypes } from "../lib/noteTypes";
import { sectionHints, templates, type Template } from "../lib/templates";
import { IconButton } from "./IconButton";

type NewType = keyof typeof templates;

type Props = { onCreate: (type: NewType, template: Template) => void; onClose: () => void };

/** The "+" flow: pick a type, then a template. */
export function NewNoteSheet({ onCreate, onClose }: Props) {
  const [type, setType] = useState<NewType | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (type: NewType) => {
    if (templates[type].length === 1) onCreate(type, templates[type][0]);
    else setType(type);
  };

  return (
    <div className="absolute inset-0 z-10 flex items-end justify-center overflow-hidden">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.55 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-on-type"
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-note-title"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
        // The extra space below stays hidden, and covers the gap when the sheet bounces up.
        className="relative -mb-10 max-h-full w-full max-w-lg overflow-y-auto rounded-t-panel border-[2.5px] border-ink bg-surface p-4 pb-14"
      >
        <div className="mb-3 flex items-center gap-3">
          {type && <IconButton icon={ArrowLeft} label="Back to note types" onClick={() => setType(null)} />}
          <h2 id="new-note-title" className="mr-auto font-display text-lg font-bold">
            {type ? `Pick a ${noteTypes[type].label.toLowerCase()} template` : "What are you making?"}
          </h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>

        {type ? (
          <ul key={type} className="grid grid-cols-2 gap-3">
            {templates[type].map((template, index) => (
              <motion.li
                key={template.name}
                initial={{ x: 48, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: index * 0.04, duration: 0.2 }}
              >
                <button
                  type="button"
                  autoFocus={index === 0}
                  onClick={() => onCreate(type, template)}
                  className={`flex size-full flex-col rounded-tile border-2 border-ink p-2.5 text-left text-on-type ${noteTypes[type].color}`}
                >
                  <Preview content={template.content} />
                  <span className="mt-2 font-display leading-tight font-bold">{template.name}</span>
                  <span className="text-sm leading-snug">{template.description}</span>
                </button>
              </motion.li>
            ))}
          </ul>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {(Object.keys(templates) as NewType[]).map((option, index) => (
              <li key={option}>
                <button
                  type="button"
                  autoFocus={index === 0}
                  onClick={() => pick(option)}
                  className={`flex size-full flex-col rounded-tile border-2 border-ink p-2.5 text-left text-on-type ${noteTypes[option].color}`}
                >
                  <span className="block font-display font-bold">{noteTypes[option].label}</span>
                  <span className="block text-sm leading-snug">{noteTypes[option].hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </motion.div>
    </div>
  );
}

/** A tiny page showing the template's first lines. */
function Preview({ content }: { content: JSONContent | null }) {
  const blocks = content?.content ?? [{ type: "paragraph" }, { type: "paragraph" }];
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
