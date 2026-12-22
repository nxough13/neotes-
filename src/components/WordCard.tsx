import { Check } from "lucide-react";
import type { Word } from "../lib/words";

/** A looked-up word as an index card. */
export function WordCard({ word, saved, children }: { word: Word; saved?: boolean; children?: React.ReactNode }) {
  return (
    <div className="rounded-button border-2 border-ink bg-surface p-3 shadow-[3px_3px_0_var(--color-hard-shadow)]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <b className="font-display text-xl wrap-anywhere">{word.term}</b>
        {(word.phonetic || word.part) && (
          <span className="text-xs opacity-75">{[word.phonetic, word.part].filter(Boolean).join(" · ")}</span>
        )}
        {word.lang && (
          <span
            className={`ml-auto rounded-full border-[1.5px] border-ink px-1.5 text-[10px] font-bold text-on-type ${
              word.lang === "Tagalog" ? "bg-todo" : "bg-words"
            }`}
          >
            {word.lang.toUpperCase()}
          </span>
        )}
      </div>
      {word.meaning ? (
        <p className="mt-1.5 text-sm leading-snug wrap-anywhere">
          {word.lang === "Tagalog" && <b>English: </b>}
          {word.meaning}
        </p>
      ) : (
        <p className="mt-1.5 text-sm italic">
          {word.lang === null ? "Waiting to look this up when you're online." : "No meaning yet."}
        </p>
      )}
      {word.example && <p className="mt-1.5 text-[13px] italic opacity-80 wrap-anywhere">"{word.example}"</p>}
      {(saved || word.tags.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {saved && (
            <span className="flex items-center gap-1 text-[11px] font-bold">
              <Check size={13} strokeWidth={3} aria-hidden className="text-reviewer" />
              Saved to Word list
            </span>
          )}
          <span className="flex-1" />
          {word.tags.map((tag) => (
            <span key={tag} className="rounded-full border-[1.5px] border-ink px-2 text-[11px] font-bold">
              #{tag}
            </span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
