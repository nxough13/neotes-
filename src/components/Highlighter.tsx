import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeNear, type Anchor } from "../lib/place";
import { createPortal } from "react-dom";
import { Highlighter as MarkerIcon, Plus, Sparkles } from "lucide-react";
import { useEditorState, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { answersHidden } from "../editor/reviewer";
import {
  acceptSuggestions,
  highlightsIn,
  markMeaning,
  markTerm,
  newHighlightId,
  removeHighlight,
  suggestionsIn,
  termAt,
  termText,
  trimmedRange,
} from "../editor/studyMarks";

type Mode = { step: "term" } | { step: "meaning"; card: string };
type Menu = {
  kind: "term" | "meaning";
  card: string;
  part: string | null;
  /** The highlight on screen: the menu goes below it, or above when there is no room. */
  anchor: Anchor;
};

const button =
  "h-9 shrink-0 rounded-button border-2 border-ink px-3 text-sm font-medium lift disabled:opacity-50";

/**
 * The Reviewer's Highlighter: drag over a word (yellow), then over its meaning (green), and it becomes a flashcard.
 * Also lights up a word's meanings on hover, and opens a small menu when a highlight is clicked.
 */
export function HighlighterTools({ editor }: { editor: Editor }) {
  const [on, setOn] = useState(false);
  const [mode, setMode] = useState<Mode>({ step: "term" });
  /** The word that just got a meaning, for "+ Another meaning". */
  const [last, setLast] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const hintBox = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const suggestions = useEditorState({
    editor,
    selector: ({ editor }) => suggestionsIn(editor.state.doc).length,
  });
  const word = mode.step === "meaning" ? termText(editor.state, mode.card) : "";

  const start = (next: Mode = { step: "term" }) => {
    setMenu(null);
    setLast(null);
    setMode(next);
    setOn(true);
    editor.commands.focus();
  };
  const stop = () => {
    setOn(false);
    setLast(null);
    setMode({ step: "term" });
  };

  // The marker cursor lives on the editor's frame, which the editor itself does not redraw.
  useEffect(() => {
    const frame = editor.view.dom.parentElement;
    if (!frame) return;
    frame.classList.toggle("highlighting-term", on && mode.step === "term");
    frame.classList.toggle(
      "highlighting-meaning",
      on && mode.step === "meaning",
    );
    return () =>
      frame.classList.remove("highlighting-term", "highlighting-meaning");
  }, [editor, on, mode.step]);

  // Highlighting: on mouse release, or Enter after selecting with the keyboard.
  useEffect(() => {
    if (!on) return;
    const apply = () => {
      const { state, view } = editor;
      const { from, to, empty } = state.selection;
      const current = modeRef.current;
      if (empty) {
        // A click on a word that is already yellow adds another meaning to it.
        const card = termAt(state, from);
        if (card && current.step === "term") setMode({ step: "meaning", card });
        return;
      }
      const range = trimmedRange(state, from, to);
      if (!range) return;
      const collapse = (tr: ReturnType<typeof markTerm>) =>
        tr.setSelection(TextSelection.create(tr.doc, range.to));
      if (current.step === "term") {
        const inside = highlightsIn(state.doc).find(
          (one) =>
            one.kind === "term" && range.from >= one.from && range.to <= one.to,
        );
        const card = inside?.card ?? newHighlightId();
        view.dispatch(
          collapse(
            inside
              ? state.tr
              : markTerm(state.tr, state, range.from, range.to, card),
          ),
        );
        setLast(null);
        setMode({ step: "meaning", card });
      } else {
        view.dispatch(
          collapse(
            markMeaning(state.tr, state, range.from, range.to, current.card),
          ),
        );
        setLast(current.card);
        setMode({ step: "term" });
      }
    };
    const dom = editor.view.dom;
    const onUp = () => setTimeout(apply, 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        stop();
      } else if (
        event.key === "Enter" &&
        dom.contains(document.activeElement) &&
        !editor.state.selection.empty
      ) {
        event.preventDefault();
        event.stopPropagation();
        apply();
      }
    };
    const onMove = (event: MouseEvent) =>
      setMouse(
        dom.contains(event.target as Node)
          ? { x: event.clientX, y: event.clientY }
          : null,
      );
    dom.addEventListener("mouseup", onUp);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousemove", onMove);
    return () => {
      dom.removeEventListener("mouseup", onUp);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousemove", onMove);
      setMouse(null);
    };
  }, [editor, on]);

  // Hovering a word lights up its meanings, and hovering a meaning lights up its word.
  useEffect(() => {
    const dom = editor.view.dom;
    const cardOf = (target: EventTarget | null) => {
      const element = (target as HTMLElement | null)?.closest?.(
        "[data-study-term],[data-study-meaning]",
      );
      return (
        element?.getAttribute("data-study-term") ??
        element?.getAttribute("data-study-meaning") ??
        null
      );
    };
    const light = (card: string | null, lit: boolean) => {
      if (!card) return;
      dom
        .querySelectorAll(
          `[data-study-term="${card}"],[data-study-meaning="${card}"]`,
        )
        .forEach((element) => element.classList.toggle("lit", lit));
    };
    const over = (event: MouseEvent) => light(cardOf(event.target), true);
    const out = (event: MouseEvent) => light(cardOf(event.target), false);
    dom.addEventListener("mouseover", over);
    dom.addEventListener("mouseout", out);
    return () => {
      dom.removeEventListener("mouseover", over);
      dom.removeEventListener("mouseout", out);
    };
  }, [editor]);

  // Clicking a highlight (with the Highlighter off) opens its menu.
  useEffect(() => {
    if (on) return;
    const dom = editor.view.dom;
    // A click's target can be redrawn between press and release, so this goes by where the cursor lands.
    const onUp = () =>
      setTimeout(() => {
        const { state, view } = editor;
        if (answersHidden(editor) || !state.selection.empty) return;
        const pos = state.selection.head;
        const all = highlightsIn(state.doc);
        const hit =
          all.find((one) => pos > one.from && pos < one.to) ??
          all.find((one) => pos >= one.from && pos <= one.to);
        if (!hit) return;
        const start = view.coordsAtPos(hit.from);
        const end = view.coordsAtPos(hit.to);
        setMenu({
          kind: hit.kind,
          card: hit.card,
          part: hit.part,
          anchor: {
            left:
              start.top === end.top
                ? start.left
                : view.dom.getBoundingClientRect().left,
            top: start.top,
            bottom: end.bottom,
          },
        });
      }, 0);
    dom.addEventListener("mouseup", onUp);
    return () => dom.removeEventListener("mouseup", onUp);
  }, [editor, on]);

  // The menu closes when typing, scrolling or clicking elsewhere.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest?.("[data-highlight-menu]"))
        close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.stopPropagation();
      close();
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", close, true);
    editor.on("update", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", close, true);
      editor.off("update", close);
    };
  }, [editor, menu]);

  // Pop-ups stay inside the window: above the word when there is no room below, and inside both side edges.
  useLayoutEffect(() => {
    const box = menuBox.current;
    if (!menu || !box) return;
    box.style.maxHeight = "";
    const spot = placeNear(menu.anchor, {
      width: box.offsetWidth,
      height: box.offsetHeight,
    });
    Object.assign(box.style, {
      left: `${spot.left}px`,
      top: `${spot.top}px`,
      maxHeight: `${spot.maxHeight}px`,
      visibility: "visible",
    });
  }, [menu]);
  useLayoutEffect(() => {
    const box = hintBox.current;
    if (!mouse || !box) return;
    const spot = placeNear(
      { left: mouse.x + 18, top: mouse.y - 4, bottom: mouse.y + 12 },
      { width: box.offsetWidth, height: box.offsetHeight },
    );
    box.style.left = `${spot.left}px`;
    box.style.top = `${spot.top}px`;
  });

  const meaningsOf = (card: string) =>
    highlightsIn(editor.state.doc).filter(
      (one) => one.kind === "meaning" && one.card === card,
    ).length;

  const hint = !on
    ? null
    : mode.step === "term"
      ? "Highlight a word"
      : `Now highlight the meaning of "${word}"`;

  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        title={
          on
            ? "Stop highlighting (Esc)"
            : "Highlight a word, then its meaning, to make a flashcard"
        }
        onClick={() => (on ? stop() : start())}
        className={`${button} flex items-center gap-1.5 font-bold ${on ? (mode.step === "term" ? "bg-todo text-on-type" : "bg-reviewer text-on-type") : "bg-surface"}`}
      >
        <MarkerIcon size={16} strokeWidth={2.4} aria-hidden />
        {on ? "Done" : "Highlighter"}
      </button>
      {on && last && mode.step === "term" && (
        <button
          type="button"
          onClick={() => start({ step: "meaning", card: last })}
          className={`${button} flex items-center gap-1 bg-reviewer font-bold text-on-type`}
        >
          <Plus size={15} strokeWidth={3} aria-hidden />
          Another meaning
        </button>
      )}
      {on && (
        <span role="status" className="text-xs font-medium">
          {hint}. Esc to stop.
        </span>
      )}
      {!on && suggestions > 0 && (
        <button
          type="button"
          title='Lines like "Photosynthesis - how plants make food". Ctrl+Z undoes it.'
          onClick={() =>
            acceptSuggestions(editor, suggestionsIn(editor.state.doc))
          }
          className={`${button} flex items-center gap-1 bg-surface`}
        >
          <Sparkles size={15} strokeWidth={2.4} aria-hidden />
          Make {suggestions} flashcard{suggestions === 1 ? "" : "s"}?
        </button>
      )}

      {on &&
        mouse &&
        createPortal(
          <div
            aria-hidden
            ref={hintBox}
            className={`pointer-events-none fixed z-50 max-w-[calc(100vw-16px)] truncate rounded-chip border-2 border-ink px-2 py-0.5 text-xs font-bold text-on-type ${mode.step === "term" ? "bg-todo" : "bg-reviewer"}`}
            style={{ left: mouse.x + 18, top: mouse.y + 18 }}
          >
            {hint}
          </div>,
          document.body,
        )}

      {menu &&
        createPortal(
          <div
            data-highlight-menu
            role="menu"
            ref={menuBox}
            className="fixed z-50 flex w-56 max-w-[calc(100vw-16px)] flex-col gap-1 overflow-y-auto rounded-button border-2 border-ink bg-surface p-1.5 text-sm text-ink lift-high"
            // Placed once its size is known (see the layout effect).
            style={{
              left: menu.anchor.left,
              top: menu.anchor.bottom + 6,
              visibility: "hidden",
            }}
          >
            <p className="px-1.5 pt-0.5 text-xs font-bold">
              {menu.kind === "term"
                ? `${termText(editor.state, menu.card)} · ${meaningsOf(menu.card) || "no"} meaning${meaningsOf(menu.card) === 1 ? "" : "s"}`
                : `A meaning of ${termText(editor.state, menu.card) || "a removed word"}`}
            </p>
            {menu.kind === "term" ? (
              <>
                <MenuItem
                  onClick={() => start({ step: "meaning", card: menu.card })}
                >
                  Add a meaning
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    removeHighlight(editor, menu.card, null);
                    setMenu(null);
                  }}
                >
                  Remove highlight and its meanings
                </MenuItem>
              </>
            ) : (
              <>
                <MenuItem
                  onClick={() => {
                    removeHighlight(editor, menu.card, menu.part);
                    start({ step: "meaning", card: menu.card });
                  }}
                >
                  Change this meaning
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    removeHighlight(editor, menu.card, menu.part);
                    setMenu(null);
                  }}
                >
                  Remove this meaning
                </MenuItem>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function MenuItem({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="rounded-[8px] px-1.5 py-1.5 text-left font-medium hover:bg-todo hover:text-on-type"
    >
      {children}
    </button>
  );
}
