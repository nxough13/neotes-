import { useEffect, useRef } from "react";
import { createNote } from "../lib/db";
import { dropDraft, keepDraft, pageOf, placeDraft } from "../lib/draft";

type Props = { onOpen: (id: string) => void };

/**
 * The notebook page next to the list when no neote is open. Typing on it starts a new Blank neote;
 * clicking it alone makes nothing. The neote's own page takes over the text and the cursor.
 */
export function EmptyPage({ onOpen }: Props) {
  const making = useRef(false);
  useEffect(() => dropDraft, []);

  const start = async (text: string) => {
    keepDraft(text);
    if (making.current || !text.trim()) return;
    making.current = true;
    try {
      const id = await createNote("blank", { content: pageOf(text) });
      placeDraft(id);
      onOpen(id);
    } catch (error) {
      console.error(error);
      // The text is still on the page, and the next letter tries again.
      making.current = false;
    }
  };

  return (
    <textarea
      aria-label="Write a new neote"
      placeholder="Start writing here, or open a neote."
      // Half-made characters, as in Japanese or on a phone keyboard, are finished first.
      onChange={(event) => {
        const { value } = event.target;
        if ((event.nativeEvent as InputEvent).isComposing) keepDraft(value);
        else void start(value);
      }}
      onCompositionEnd={(event) => void start(event.currentTarget.value)}
      className="ruled-paper block size-full resize-none pt-8 pr-6 pl-14 text-base leading-8 outline-none select-text placeholder:text-ink placeholder:opacity-70"
    />
  );
}
