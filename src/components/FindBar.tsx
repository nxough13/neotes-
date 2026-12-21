import { useEffect, useRef } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { find, findState } from "../editor/find";
import { IconButton } from "./IconButton";

type Props = {
  editor: Editor;
  /** Goes up each time Ctrl+F is pressed again. */
  focusCount: number;
  onClose: () => void;
};

export function FindBar({ editor, focusCount, onClose }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const { query, index, matches } = useEditorState({
    editor,
    selector: ({ editor }) => findState(editor),
  });

  useEffect(() => input.current?.select(), [focusCount]);

  const close = () => {
    find(editor, "");
    onClose();
    editor.commands.focus();
  };

  return (
    <div role="search" className="flex items-center gap-2 pb-3">
      <input
        ref={input}
        type="text"
        autoFocus
        aria-label="Find in this neote"
        placeholder="Find in this neote"
        value={query}
        onChange={(event) => find(editor, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") find(editor, query, index + (event.shiftKey ? -1 : 1));
          if (event.key === "Escape") close();
        }}
        className="h-9 min-w-0 flex-1 rounded-button border-2 border-ink bg-surface px-3 text-sm outline-none"
      />
      <span role="status" className="shrink-0 text-sm tabular-nums">
        {query && (matches.length ? `${index + 1} of ${matches.length}` : "None")}
      </span>
      <IconButton icon={ChevronUp} label="Previous (Shift+Enter)" onClick={() => find(editor, query, index - 1)} />
      <IconButton icon={ChevronDown} label="Next (Enter)" onClick={() => find(editor, query, index + 1)} />
      <IconButton icon={X} label="Close find" onClick={close} />
    </div>
  );
}
