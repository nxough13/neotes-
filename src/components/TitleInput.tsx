import { useEffect, useState, type Ref } from "react";
import { hasUnsaved, saveSoon } from "../lib/autosave";
import type { Note } from "../lib/db";

type Props = {
  note: Note;
  autoFocus?: boolean;
  /** Runs on Enter and Tab. */
  onNext: () => void;
  ref?: Ref<HTMLInputElement>;
};

export function TitleInput({ note, autoFocus, onNext, ref }: Props) {
  const [title, setTitle] = useState(note.title);

  useEffect(() => {
    if (!hasUnsaved(note.id)) setTitle(note.title);
  }, [note.id, note.title]);

  return (
    <input
      ref={ref}
      type="text"
      aria-label="Title"
      placeholder="Title"
      value={title}
      autoFocus={autoFocus}
      onChange={(event) => {
        setTitle(event.target.value);
        saveSoon(note.id, { title: event.target.value });
      }}
      onKeyDown={(event) => {
        const next = event.key === "Enter" || (event.key === "Tab" && !event.shiftKey);
        if (next && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onNext();
        }
      }}
      className="h-8 w-full shrink-0 bg-transparent font-display text-2xl font-bold outline-none placeholder:text-ink placeholder:opacity-60"
    />
  );
}
