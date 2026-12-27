import { useEffect, useRef, useState } from "react";
import { changeWords, saveWord, wordListId } from "../lib/wordList";
import {
  lookUp,
  newWord,
  sameWord,
  savedFields,
  sourceName,
  type Lookup,
  type Word,
} from "../lib/words";
import { Sheet } from "./Sheet";
import { bigButton, textField } from "./styles";
import { WordCard } from "./WordCard";
import { GoogleButton } from "./GoogleButton";

type Props = {
  /** The selected words when Ctrl+D was pressed. */
  start: string;
  onOpenList: (id: string) => void;
  onClose: () => void;
};

/** Ctrl+D: the meaning of the selected word, saved to the word list. */
export function LookupSheet({ start, onOpenList, onClose }: Props) {
  const [text, setText] = useState(start);
  const [term, setTerm] = useState("");
  const [result, setResult] = useState<Lookup | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /** The word as saved, after any change made here. */
  const [word, setWord] = useState<Word | null>(null);
  const asked = useRef(0);

  const find = async (word: string) => {
    const clean = word.trim();
    if (!clean) return;
    const ask = ++asked.current;
    setTerm(clean);
    setResult(null);
    setSaved(null);
    setWord(null);
    const lookup = await lookUp(clean).catch((): Lookup => ({
      kind: "offline",
    }));
    if (ask !== asked.current) return;
    setResult(lookup);
    if (lookup.kind === "found") {
      const list = await wordListId();
      await saveWord(list, clean, lookup.meanings[0]);
      setWord(newWord(clean, lookup.meanings[0]));
      setSaved(list);
    }
  };

  useEffect(() => {
    if (start.trim()) void find(start);
    // Only for the words that were selected when it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Sheet title="Look up a word" onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void find(text);
        }}
      >
        <label className="font-medium">
          Word, in English or Tagalog
          <input
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={`${textField} mt-1 w-full`}
          />
        </label>
        <div role="status" aria-live="polite">
          {term && !result && <p className="text-sm">Looking up {term}…</p>}
          {result?.kind === "found" && (
            <WordCard
              word={word ?? newWord(term, result.meanings[0])}
              saved={Boolean(saved)}
              choices={result.meanings[0].choices}
              onChange={
                saved && word
                  ? (changes) => {
                      setWord({ ...word, ...changes });
                      void changeWords(saved, (all) =>
                        all.map((one) =>
                          sameWord(one.term, word.term)
                            ? { ...one, ...changes }
                            : one,
                        ),
                      ).catch(console.error);
                    }
                  : undefined
              }
            />
          )}
          {result?.kind === "found" &&
            result.meanings.length > 1 &&
            saved &&
            word && (
              <div className="mt-2 flex flex-col gap-1.5 text-xs">
                {result.meanings
                  .filter(
                    (meaning) =>
                      meaning.lang !== word.lang ||
                      meaning.source !== word.source,
                  )
                  .map((meaning) => (
                    <button
                      key={`${meaning.lang}-${meaning.source ?? ""}`}
                      type="button"
                      onClick={() => {
                        const changes = {
                          ...savedFields(meaning),
                          senses: meaning.senses ?? [],
                        };
                        setWord({ ...word, ...changes });
                        void changeWords(saved, (all) =>
                          all.map((one) =>
                            sameWord(one.term, word.term)
                              ? { ...one, ...changes }
                              : one,
                          ),
                        ).catch(console.error);
                      }}
                      className="text-left underline"
                    >
                      It's also {sourceName(meaning)}:{" "}
                      {meaning.meaning.slice(0, 80)}
                      {meaning.meaning.length > 80 ? "…" : ""} Use this one
                    </button>
                  ))}
              </div>
            )}
          {result?.kind === "found" && <GoogleButton term={term} small />}
          {result?.kind === "missing" && (
            <div className="text-sm">
              No meaning found for <b>{term}</b>.
              {result.suggestions.length > 0 && (
                <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  Did you mean
                  {result.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setText(suggestion);
                        void find(suggestion);
                      }}
                      className="h-7 rounded-full border-2 border-ink bg-words px-2.5 text-xs font-bold text-on-type"
                    >
                      {suggestion}
                    </button>
                  ))}
                </span>
              )}
            </div>
          )}
          {result?.kind === "missing" && <GoogleButton term={term} />}
          {result?.kind === "offline" && (
            <p className="text-sm">
              No internet right now. Try again once you're online.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className={`${bigButton} bg-words text-on-type`}
          >
            Look up
          </button>
          {saved && (
            <button
              type="button"
              onClick={() => onOpenList(saved)}
              className={`${bigButton} bg-surface`}
            >
              Open word list
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
