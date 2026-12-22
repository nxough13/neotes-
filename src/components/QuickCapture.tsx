import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Search } from "lucide-react";
import "../lib/theme";
import { captureToNote } from "../lib/capture";
import { createNote, updateNote } from "../lib/db";
import { saveWord, wordListId } from "../lib/wordList";
import { lookUp, type Lookup } from "../lib/words";
import { bigButton } from "./styles";

const hide = () => invoke("capture_hide").catch(console.error);

/** The box Ctrl+Alt+Space opens over any app. Enter saves, "?word" looks a word up. */
export function QuickCapture() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{
    term: string;
    lookup: Lookup | null;
  } | null>(null);
  const [done, setDone] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  // Each time it is opened again, start clean with the cursor in the box.
  useEffect(() => {
    const fresh = () => {
      setText("");
      setResult(null);
      setDone("");
      box.current?.focus();
    };
    window.addEventListener("focus", fresh);
    return () => window.removeEventListener("focus", fresh);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") void hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const finish = (message: string) => {
    setDone(message);
    setText("");
    setResult(null);
    setTimeout(() => void hide(), 900);
  };

  const look = async (term: string) => {
    setText(`?${term}`);
    setResult({ term, lookup: null });
    setResult({ term, lookup: await lookUp(term) });
  };

  const submit = async () => {
    const typed = text.trim();
    if (!typed) return;
    if (typed.startsWith("?")) {
      const term = typed.slice(1).trim();
      if (term) await look(term);
      return;
    }
    const { title, content } = captureToNote(typed);
    const id = await createNote("note");
    // Saved as a change, so it syncs like anything typed in Neotes.
    await updateNote(id, { title, content });
    finish("Saved as a new Note");
  };

  const keepWord = async () => {
    if (!result?.lookup || result.lookup.kind !== "found") return;
    await saveWord(await wordListId(), result.term, result.lookup.meanings[0]);
    finish(`Added "${result.term}" to your Words`);
  };

  const lookup = result?.lookup;
  return (
    <div className="flex h-screen flex-col p-3">
      <div className="flex max-h-full flex-col overflow-hidden rounded-tile border-2 border-ink bg-surface shadow-button">
        <form
          className="flex items-start gap-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <textarea
            ref={box}
            autoFocus
            rows={Math.min(5, Math.max(2, text.split("\n").length))}
            value={text}
            aria-label="Quick note"
            placeholder="Jot something down, or ?word to look it up"
            onChange={(event) => {
              setText(event.target.value);
              setDone("");
              if (!event.target.value.startsWith("?")) setResult(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit();
              }
            }}
            className="min-w-0 flex-1 resize-none bg-transparent text-base outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className={`${bigButton} bg-todo text-on-type`}
          >
            {text.trim().startsWith("?") ? (
              <Search size={16} strokeWidth={2.6} aria-label="Look up" />
            ) : (
              "Save"
            )}
          </button>
        </form>

        {result && (
          <div
            className="overflow-y-auto border-t-2 border-ink px-3 py-2.5 text-sm"
            aria-live="polite"
          >
            {!lookup ? (
              <p>Looking up "{result.term}"…</p>
            ) : lookup.kind === "offline" ? (
              <p>Can't look words up without internet.</p>
            ) : lookup.kind === "missing" ? (
              <p>
                No meaning found for "{result.term}".
                {lookup.suggestions.length > 0 && " Did you mean "}
                {lookup.suggestions.map((word, index) => (
                  <span key={word}>
                    {index > 0 && ", "}
                    <button
                      type="button"
                      onClick={() => void look(word)}
                      className="font-bold underline"
                    >
                      {word}
                    </button>
                  </span>
                ))}
                {lookup.suggestions.length > 0 && "?"}
              </p>
            ) : (
              <>
                {lookup.meanings.map((meaning) => (
                  <div key={meaning.lang} className="mb-2">
                    <p className="font-display font-bold">
                      {result.term}{" "}
                      <span className="font-sans text-xs font-normal opacity-70">
                        {[meaning.lang, meaning.part, meaning.phonetic]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </p>
                    <p>{meaning.meaning}</p>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => void keepWord()}
                  className={`${bigButton} bg-words text-on-type`}
                >
                  Add to Words
                </button>
              </>
            )}
          </div>
        )}

        <p className="flex items-center gap-1.5 border-t-2 border-ink/20 px-3 py-1.5 text-xs opacity-75">
          {done ? (
            <>
              <Check size={14} strokeWidth={3} aria-hidden /> {done}
            </>
          ) : (
            "Enter saves · Shift+Enter for a new line · Esc closes"
          )}
        </p>
      </div>
    </div>
  );
}
