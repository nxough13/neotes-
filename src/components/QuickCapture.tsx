import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, ChevronDown, GripHorizontal, Search } from "lucide-react";
import "../lib/theme";
import { useLiveQuery } from "dexie-react-hooks";
import { QUICK_TITLE } from "../lib/capture";
import { capturable, saveCapture } from "../lib/captureTo";
import { isLive } from "../lib/db";
import { readableNotes } from "../lib/readable";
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
  const [target, setTarget] = useState("quick");
  const [wordTarget, setWordTarget] = useState("latest");
  const notes = useLiveQuery(readableNotes, []) ?? [];
  const recent = [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
  const places = recent
    .filter((note) => capturable(note) && note.title !== QUICK_TITLE)
    .slice(0, 30);
  const wordLists = recent.filter(
    (note) => isLive(note) && !note.conflictOf && note.type === "word",
  );
  const looking = text.trim().startsWith("?");
  const box = useRef<HTMLTextAreaElement>(null);

  // Each time it is opened again, start clean with the cursor in the box.
  useEffect(() => {
    const fresh = () => {
      setText("");
      setResult(null);
      setDone("");
      setTarget("quick");
      setWordTarget("latest");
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
    try {
      finish(`Added to ${await saveCapture(typed, target)}`);
    } catch (error) {
      console.error(error);
      setDone("Could not save. Pick another neote and try again.");
    }
  };

  const keepWord = async () => {
    if (!result?.lookup || result.lookup.kind !== "found") return;
    const list = wordTarget === "latest" ? await wordListId() : wordTarget;
    await saveWord(list, result.term, result.lookup.meanings[0]);
    const name = notes.find((note) => note.id === list)?.title || "your Words";
    finish(`Added "${result.term}" to ${name}`);
  };

  const lookup = result?.lookup;
  return (
    <div className="flex h-screen flex-col p-3">
      <div className="flex max-h-full flex-col overflow-hidden rounded-tile border-2 border-ink bg-surface shadow-button">
        {/* Drag here to move the box out of the way. */}
        <div
          data-tauri-drag-region
          title="Drag to move"
          className="flex h-5 shrink-0 grabbable items-center justify-center border-b-2 border-ink/20"
        >
          <GripHorizontal
            size={16}
            strokeWidth={2.4}
            aria-hidden
            className="pointer-events-none opacity-60"
          />
        </div>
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
                  <div
                    key={`${meaning.lang}-${meaning.source ?? ""}`}
                    className="mb-2"
                  >
                    <p className="font-display font-bold">
                      {result.term}{" "}
                      <span className="font-sans text-xs font-normal opacity-70">
                        {[
                          meaning.source ? "Wikipedia" : meaning.lang,
                          meaning.part,
                          meaning.phonetic,
                        ]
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

        <div className="flex items-start gap-2 border-t-2 border-ink/20 px-3 py-1.5 text-sm font-medium">
          <span className="py-1">{looking ? "Add words to" : "Add to"}</span>
          {looking ? (
            <Picker
              value={wordTarget}
              onPick={(picked) => {
                setWordTarget(picked);
                box.current?.focus();
              }}
              options={[
                {
                  value: "latest",
                  label: wordLists[0]?.title || "A new Words list",
                },
                ...wordLists.slice(1).map((note) => ({
                  value: note.id,
                  label: note.title || "Untitled",
                })),
              ]}
            />
          ) : (
            <Picker
              value={target}
              onPick={(picked) => {
                setTarget(picked);
                box.current?.focus();
              }}
              options={[
                { value: "quick", label: QUICK_TITLE },
                { value: "new", label: "A new Note" },
                ...places.map((note) => ({
                  value: note.id,
                  label: note.title || "Untitled",
                })),
              ]}
            />
          )}
        </div>
        <p className="flex items-center gap-1.5 border-t-2 border-ink/20 px-3 py-1.5 text-xs opacity-75">
          {done ? (
            <>
              <Check size={14} strokeWidth={3} aria-hidden /> {done}
            </>
          ) : looking ? (
            "Enter looks it up · Esc closes"
          ) : (
            "Enter saves · Shift+Enter for a new line · Esc closes"
          )}
        </p>
      </div>
    </div>
  );
}

type Option = { value: string; label: string };

/**
 * A list that opens inside the box. A real drop-down opens as its own little window on Windows,
 * which would make the box think it was left and close.
 */
function Picker({
  value,
  options,
  onPick,
}: {
  value: string;
  options: Option[];
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current =
    options.find((option) => option.value === value) ?? options[0];
  return (
    <div className="min-w-0 flex-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-8 w-full items-center justify-between gap-2 rounded-button border-2 border-ink bg-surface px-2 text-left"
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown
          size={14}
          strokeWidth={2.6}
          aria-hidden
          className="shrink-0"
        />
      </button>
      {open && (
        <ul
          role="listbox"
          className="mt-1 max-h-36 overflow-y-auto rounded-button border-2 border-ink bg-surface p-1"
        >
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => {
                  onPick(option.value);
                  setOpen(false);
                }}
                className={`w-full truncate rounded-chip px-2 py-1 text-left hover:bg-paper ${option.value === value ? "font-bold" : ""}`}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
