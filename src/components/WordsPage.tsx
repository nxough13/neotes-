import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { toTags } from "../lib/websites";
import { changeWords, saveWord } from "../lib/wordList";
import {
  lookUp,
  savedFields,
  sourceName,
  sameWord,
  wordsIn,
  type Lookup,
  type Meaning,
  type Word,
} from "../lib/words";
import { cardsOf, canQuiz } from "../lib/study";
import { PageFrame, type PageProps } from "./PageFrame";
import { Study, type StudyMode } from "./Study";
import { textField } from "./styles";
import { TickBox } from "./TickBox";
import { TitleInput } from "./TitleInput";
import { GoogleButton } from "./GoogleButton";
import { WordCard } from "./WordCard";
import { useMiniGuide } from "../lib/guide";
import { desktop } from "../lib/platform";

type Sort = "newest" | "az";

/** Words looked up and kept, with flashcards and a quiz. */
export function WordsPage(props: PageProps) {
  useMiniGuide("word");
  const { note } = props;
  const words = wordsIn(note.content);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  /** The word shown on the big card: the last one looked up. */
  const [shownId, setShownId] = useState<string | null>(null);
  const [result, setResult] = useState<{
    term: string;
    lookup: Lookup;
    meanings?: Meaning[];
  } | null>(null);
  const [sort, setSort] = useState<Sort>("newest");
  const [tag, setTag] = useState<string | null>(null);
  const [hideLearned, setHideLearned] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [studying, setStudying] = useState<StudyMode | null>(null);
  const box = useRef<HTMLInputElement>(null);

  const edit = (id: string, changes: Partial<Word>) =>
    void changeWords(note.id, (all) =>
      all.map((word) => (word.id === id ? { ...word, ...changes } : word)),
    ).catch(console.error);

  const remove = (id: string) =>
    void changeWords(note.id, (all) =>
      all.filter((word) => word.id !== id),
    ).catch(console.error);

  const find = async (term: string) => {
    const word = term.trim();
    if (!word || busy) return;
    const old = words.find((one) => sameWord(one.term, word));
    if (old?.meaning) {
      setShownId(old.id);
      setResult(null);
      setText("");
      return;
    }
    setBusy(true);
    try {
      const lookup = await lookUp(word);
      if (lookup.kind === "found") {
        setShownId(await saveWord(note.id, word, lookup.meanings[0]));
        setResult({ term: word, lookup, meanings: lookup.meanings });
        setText("");
      } else if (lookup.kind === "offline") {
        setShownId(await saveWord(note.id, word, null));
        setResult({ term: word, lookup });
        setText("");
      } else {
        setShownId(null);
        setResult({ term: word, lookup });
      }
    } finally {
      setBusy(false);
    }
  };

  // Words saved without internet get their meaning once it is back.
  useEffect(() => {
    let stopped = false;
    const fill = async () => {
      for (const word of wordsIn(note.content).filter(
        (one) => one.lang === null && !one.meaning,
      )) {
        const lookup = await lookUp(word.term).catch(() => null);
        if (stopped || !lookup || lookup.kind === "offline") return;
        await changeWords(note.id, (all) =>
          all.map((one) =>
            one.id !== word.id
              ? one
              : lookup.kind === "found"
                ? { ...one, ...savedFields(lookup.meanings[0]) }
                : { ...one, lang: "English" as const },
          ),
        );
      }
    };
    void fill().catch(console.error);
    window.addEventListener("online", fill);
    return () => {
      stopped = true;
      window.removeEventListener("online", fill);
    };
    // Once when the page opens, and when the internet comes back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  const shown = words.find((word) => word.id === shownId) ?? null;
  const tags = [...new Set(words.flatMap((word) => word.tags))].sort();
  const listed = words
    .filter((word) => word.id !== shown?.id)
    .filter((word) => !tag || word.tags.includes(tag))
    .filter((word) => !hideLearned || !word.learned)
    .sort((a, b) =>
      sort === "az" ? a.term.localeCompare(b.term) : b.addedAt - a.addedAt,
    );
  const cards = cardsOf(note);
  const learned = words.filter((word) => word.learned).length;

  return (
    <PageFrame
      {...props}
      sheet={
        studying && (
          <Study
            key="study"
            note={note}
            mode={studying}
            cards={cards}
            onMode={setStudying}
            onClose={() => setStudying(null)}
          />
        )
      }
    >
      <div className="flex min-h-full flex-col bg-paper text-ink">
        <div className="flex-1 px-4 pt-4 pb-4">
          <TitleInput note={note} onNext={() => box.current?.focus()} />
          <p className="text-xs font-bold uppercase opacity-75">
            {words.length} word{words.length === 1 ? "" : "s"} · {learned}{" "}
            learned
          </p>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              find(text).catch(console.error);
            }}
            className="mt-3 flex h-11 items-center gap-2 rounded-button border-2 border-ink bg-surface px-3"
          >
            <Search
              size={16}
              strokeWidth={2.6}
              aria-hidden
              className="shrink-0"
            />
            <input
              ref={box}
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              aria-label="Look up a word, in English or Tagalog"
              placeholder="Look up a word, English or Tagalog"
              value={text}
              onChange={(event) => setText(event.target.value)}
              className="min-w-0 flex-1 bg-transparent font-bold outline-none placeholder:font-normal"
            />
            <span className="text-[11px] opacity-75">
              {busy ? "Looking up…" : "Enter"}
            </span>
          </form>

          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex flex-col gap-2"
          >
            {result?.lookup.kind === "missing" && (
              <div className="rounded-button border-2 border-dashed border-ink p-3 text-sm">
                <p>
                  No meaning found for <b>{result.term}</b>.
                </p>
                {result.lookup.suggestions.length > 0 && (
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    Did you mean
                    {result.lookup.suggestions.map((suggestion) => (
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
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void saveWord(note.id, result.term, null).then((id) => {
                      edit(id, { lang: "English" });
                      setShownId(id);
                      setOpen(id);
                      setResult(null);
                      setText("");
                    });
                  }}
                  className="mt-2 text-xs font-bold underline"
                >
                  Save it and write the meaning myself
                </button>
                <GoogleButton term={result.term} />
              </div>
            )}
            {result?.lookup.kind === "offline" && (
              <p className="text-sm">
                No internet right now. It's saved, and the meaning fills in once
                you're online.
              </p>
            )}
          </div>

          {shown && (
            <div className="mt-1">
              <WordCard
                word={shown}
                saved
                onChange={(changes) => edit(shown.id, changes)}
                choices={
                  result && sameWord(result.term, shown.term)
                    ? result.meanings?.find((one) => one.lang === shown.lang)
                        ?.choices
                    : undefined
                }
              >
                {result?.meanings &&
                  result.meanings.length > 1 &&
                  sameWord(result.term, shown.term) && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-dashed border-rule pt-2 text-xs">
                      {result.meanings
                        .filter(
                          (meaning) =>
                            meaning.lang !== shown.lang ||
                            meaning.source !== shown.source,
                        )
                        .map((meaning) => (
                          <button
                            key={`${meaning.lang}-${meaning.source ?? ""}`}
                            type="button"
                            onClick={() => edit(shown.id, savedFields(meaning))}
                            className="text-left underline"
                          >
                            It's also {sourceName(meaning)}:{" "}
                            {meaning.meaning.slice(0, 70)}
                            {meaning.meaning.length > 70 ? "…" : ""} Use this
                            one
                          </button>
                        ))}
                    </div>
                  )}
                <GoogleButton term={shown.term} small />
              </WordCard>
              <WordTools
                key={shown.id}
                word={shown}
                onEdit={(changes) => edit(shown.id, changes)}
                onRemove={() => remove(shown.id)}
              />
            </div>
          )}

          {words.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              <h2 className="mr-auto text-[11px] font-bold tracking-[0.06em] opacity-75">
                {shown ? "EARLIER" : "YOUR WORDS"}
              </h2>
              {tags.map((one) => (
                <button
                  key={one}
                  type="button"
                  aria-pressed={tag === one}
                  onClick={() => setTag(tag === one ? null : one)}
                  className={`h-7 rounded-full border-2 border-ink px-2 text-xs font-bold ${tag === one ? "bg-ink text-surface" : ""}`}
                >
                  #{one}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={hideLearned}
                onClick={() => setHideLearned(!hideLearned)}
                className={`h-7 rounded-full border-2 border-ink px-2 text-xs font-bold ${hideLearned ? "bg-ink text-surface" : ""}`}
              >
                Hide learned
              </button>
              <select
                aria-label="Sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                className="h-7 rounded-full border-2 border-ink bg-surface px-1.5 text-xs font-bold"
              >
                <option value="newest">Newest</option>
                <option value="az">A to Z</option>
              </select>
            </div>
          )}
          <ul className="mt-1 border-t border-rule text-sm">
            {listed.map((word) => (
              <li key={word.id} className="border-b border-rule">
                <button
                  type="button"
                  aria-expanded={open === word.id}
                  onClick={() => setOpen(open === word.id ? null : word.id)}
                  className={`flex min-h-9 w-full items-baseline gap-1.5 py-1.5 text-left ${word.learned ? "opacity-60" : ""}`}
                >
                  <b className="shrink-0">{word.term}</b>
                  <span className="truncate">
                    ·{" "}
                    {word.meaning ||
                      (word.lang === null
                        ? "looks up when online"
                        : "no meaning yet")}
                    {word.lang === "Tagalog" && " (TL)"}
                  </span>
                  {word.learned && (
                    <span className="ml-auto shrink-0 text-[11px] font-bold">
                      Learned
                    </span>
                  )}
                </button>
                {open === word.id && (
                  <div className="pb-2.5">
                    <WordCard word={word} />
                    <WordTools
                      word={word}
                      onEdit={(changes) => edit(word.id, changes)}
                      onRemove={() => remove(word.id)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {words.length === 0 && (
            <p className="mt-3 text-sm">
              Type a word and press Enter. English meanings come from the Free
              Dictionary, Tagalog ones from Wiktionary.
              {desktop && " In any neote, select a word and press Ctrl+D."}
            </p>
          )}
        </div>

        <div className="sticky bottom-0 flex gap-2 border-t-2 border-rule bg-surface px-3.5 py-2.5">
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={() => setStudying("flashcards")}
            className="h-11 flex-1 rounded-button border-2 border-ink bg-words px-3 font-bold text-on-type lift disabled:opacity-50"
          >
            {cards.length === 0
              ? "No words to study yet"
              : `Study ${cards.length} word${cards.length === 1 ? "" : "s"}`}
          </button>
          {canQuiz(cards) && (
            <button
              type="button"
              onClick={() => setStudying("quiz")}
              className="h-11 rounded-button border-2 border-ink bg-prompt px-4 font-bold text-on-type lift"
            >
              Quiz
            </button>
          )}
        </div>
      </div>
    </PageFrame>
  );
}

/** Tags, learned, meaning and remove, under an open word. */
function WordTools({
  word,
  onEdit,
  onRemove,
}: {
  word: Word;
  onEdit: (changes: Partial<Word>) => void;
  onRemove: () => void;
}) {
  const [tags, setTags] = useState(word.tags.map((tag) => `#${tag}`).join(" "));
  const [removing, setRemoving] = useState(false);
  return (
    <div className="mt-2 flex flex-col gap-2 text-sm">
      <label className="font-medium">
        Meaning
        <textarea
          rows={2}
          defaultValue={word.meaning}
          onBlur={(event) =>
            event.target.value.trim() !== word.meaning &&
            onEdit({ meaning: event.target.value.trim() })
          }
          className={`${textField} mt-1 h-auto w-full py-1.5`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-0 flex-1 items-center gap-2 font-medium">
          Tags
          <input
            type="text"
            autoComplete="off"
            placeholder="#kdrama #school"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            onBlur={() => onEdit({ tags: toTags(tags) })}
            className={`${textField} h-9 min-w-0 flex-1`}
          />
        </label>
        <div className="flex items-center gap-1 font-medium">
          <TickBox
            on={word.learned}
            label="Learned"
            onClick={() => onEdit({ learned: !word.learned })}
          />
          <span aria-hidden>Learned</span>
        </div>
      </div>
      {removing ? (
        <p className="flex items-center gap-2">
          Remove {word.term}?
          <button
            type="button"
            onClick={onRemove}
            className="h-8 rounded-button border-2 border-ink px-2.5 font-bold"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => setRemoving(false)}
            className="underline"
          >
            Keep
          </button>
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setRemoving(true)}
          className="self-start text-xs underline"
        >
          Remove word
        </button>
      )}
    </div>
  );
}
