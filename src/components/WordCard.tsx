import { Check } from "lucide-react";
import { withMain, type Sense, type Word } from "../lib/words";
import { openWebsite } from "../lib/websites";

/** A looked-up word as an index card. */
export function WordCard({
  word,
  saved,
  children,
  choices,
  onChange,
}: {
  word: Word;
  saved?: boolean;
  children?: React.ReactNode;
  /** Every meaning the dictionary gave, to pick another main one from. */
  choices?: Sense[];
  /** Given when the meanings can be changed here. */
  onChange?: (changes: Partial<Word>) => void;
}) {
  const makeMain = (sense: Sense) => onChange?.(withMain(word, sense));
  const senses = word.senses ?? [];
  const shown = [word.meaning, ...senses.map((sense) => sense.meaning)];
  const more = (choices ?? []).filter(
    (sense) => !shown.includes(sense.meaning),
  );
  return (
    <div className="rounded-button border-2 border-ink bg-surface p-3 shadow-[3px_3px_0_var(--color-hard-shadow)]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <b className="font-display text-xl wrap-anywhere">{word.term}</b>
        {(word.phonetic || word.part) && (
          <span className="text-xs opacity-75">
            {[word.phonetic, word.part].filter(Boolean).join(" · ")}
          </span>
        )}
        {word.source === "wikipedia" ? (
          <span className="ml-auto rounded-full border-[1.5px] border-ink bg-surface px-1.5 text-[10px] font-bold">
            WIKIPEDIA
          </span>
        ) : (
          word.lang && (
            <span
              className={`ml-auto rounded-full border-[1.5px] border-ink px-1.5 text-[10px] font-bold text-on-type ${
                word.lang === "Tagalog" ? "bg-todo" : "bg-words"
              }`}
            >
              {word.lang.toUpperCase()}
            </span>
          )
        )}
      </div>
      {word.meaning ? (
        <p className="mt-1.5 text-sm leading-snug wrap-anywhere">
          {word.lang === "Tagalog" && <b>English: </b>}
          {word.meaning}
        </p>
      ) : (
        <p className="mt-1.5 text-sm italic">
          {word.lang === null
            ? "Waiting to look this up when you're online."
            : "No meaning yet."}
        </p>
      )}
      {word.example && (
        <p className="mt-1.5 text-[13px] italic opacity-80 wrap-anywhere">
          "{word.example}"
        </p>
      )}
      {word.link && (
        <a
          href={word.link}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            event.preventDefault();
            void openWebsite(word.link!);
          }}
          className="mt-1.5 inline-block text-xs font-bold underline"
        >
          Read more on Wikipedia
        </a>
      )}
      {senses.length > 0 && (
        <ol className="mt-2 flex flex-col gap-1.5 border-t border-dashed border-rule pt-2 text-sm leading-snug">
          {senses.map((sense, index) => (
            <li key={sense.meaning} className="wrap-anywhere">
              <b>{index + 2}.</b>{" "}
              {sense.part && <i className="opacity-75">{sense.part} </i>}
              {sense.meaning}
              {onChange && (
                <button
                  type="button"
                  onClick={() => makeMain(sense)}
                  className="ml-1.5 text-xs font-bold underline"
                >
                  Make main
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {((word.synonyms?.length ?? 0) > 0 ||
        (word.antonyms?.length ?? 0) > 0) && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[13px]">
          {(word.synonyms?.length ?? 0) > 0 && (
            <>
              <dt className="font-bold">Synonyms</dt>
              <dd className="wrap-anywhere">{word.synonyms!.join(", ")}</dd>
            </>
          )}
          {(word.antonyms?.length ?? 0) > 0 && (
            <>
              <dt className="font-bold">Antonyms</dt>
              <dd className="wrap-anywhere">{word.antonyms!.join(", ")}</dd>
            </>
          )}
        </dl>
      )}
      {onChange && more.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-xs font-bold underline">
            Not the meaning you wanted? {more.length} more
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {more.map((sense) => (
              <li key={sense.meaning} className="leading-snug wrap-anywhere">
                {sense.part && <i className="opacity-75">{sense.part} </i>}
                {sense.meaning}
                <button
                  type="button"
                  onClick={() => makeMain(sense)}
                  className="ml-1.5 text-xs font-bold underline"
                >
                  Use this
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {(saved || word.tags.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {saved && (
            <span className="flex items-center gap-1 text-[11px] font-bold">
              <Check
                size={13}
                strokeWidth={3}
                aria-hidden
                className="text-reviewer"
              />
              Saved to Word list
            </span>
          )}
          <span className="flex-1" />
          {word.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full border-[1.5px] border-ink px-2 text-[11px] font-bold"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}
