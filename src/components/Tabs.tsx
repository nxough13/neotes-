import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Lock, X } from "lucide-react";
import type { Note } from "../lib/db";
import { colorOf } from "../lib/noteTypes";

type Props = {
  tabs: Note[];
  activeId: string;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
  onCloseAll: () => void;
};

/**
 * Section tabs. The active one is taller and joins the page below it. When they do not all fit,
 * the edges fade and arrows show that the row slides sideways.
 */
export function Tabs({ tabs, activeId, onOpen, onClose, onCloseAll }: Props) {
  const row = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = () => {
    if (!row.current) return;
    const { scrollLeft, clientWidth, scrollWidth } = row.current;
    const next = {
      left: scrollLeft > 1,
      right: scrollLeft + clientWidth < scrollWidth - 1,
    };
    setMore((now) =>
      now.left === next.left && now.right === next.right ? now : next,
    );
  };

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row.current!);
    return () => observer.disconnect();
  }, [tabs.length]);

  // The tab that is showing is always in view.
  useEffect(() => {
    row.current
      ?.querySelector("[aria-current]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId]);

  const slide = (step: number) =>
    row.current!.scrollBy({
      left: step * row.current!.clientWidth * 0.7,
      behavior: "smooth",
    });

  // A mouse wheel only turns up and down.
  const onWheel = (event: React.WheelEvent) => {
    if (!event.deltaX) row.current!.scrollLeft += event.deltaY;
  };

  const arrow =
    "mb-1 grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-surface";

  return (
    <div className="flex shrink-0 items-end gap-1 border-b-2 border-ink pr-2 pl-1">
      {more.left && (
        <button
          type="button"
          aria-label="More tabs to the left"
          title="More tabs to the left"
          onClick={() => slide(-1)}
          className={arrow}
        >
          <ChevronLeft size={16} strokeWidth={2.4} aria-hidden />
        </button>
      )}
      <nav
        ref={row}
        aria-label="Open neotes"
        onScroll={measure}
        onWheel={onWheel}
        style={{
          maskImage: `linear-gradient(to right, ${more.left ? "transparent" : "#000"}, #000 24px calc(100% - 24px), ${more.right ? "transparent" : "#000"})`,
        }}
        className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto px-2 pt-2 [scrollbar-width:none]"
      >
        {tabs.map((note) => {
          const active = note.id === activeId;
          const title = note.title || "Untitled";
          return (
            <div
              key={note.id}
              className={`flex max-w-40 min-w-20 shrink-0 items-center rounded-t-button border-2 border-b-0 border-ink text-on-type ${colorOf(note)} ${
                active ? "h-10" : "h-9 opacity-80"
              }`}
            >
              <button
                type="button"
                aria-current={active || undefined}
                title={title}
                onClick={() => onOpen(note.id)}
                className={`flex h-full min-w-0 flex-1 items-center gap-1 pl-2.5 text-left text-sm ${active ? "font-bold" : "font-medium"}`}
              >
                {note.type === "password" && (
                  <Lock
                    size={12}
                    strokeWidth={3}
                    aria-hidden
                    className="shrink-0"
                  />
                )}
                <span className="truncate">{title}</span>
              </button>
              <button
                type="button"
                aria-label={`Close ${title}`}
                title="Close tab"
                onClick={() => onClose(note.id)}
                className="grid h-full w-7 shrink-0 place-items-center"
              >
                <X size={14} strokeWidth={2.4} aria-hidden />
              </button>
            </div>
          );
        })}
      </nav>
      {more.right && (
        <button
          type="button"
          aria-label="More tabs to the right"
          title="More tabs to the right"
          onClick={() => slide(1)}
          className={arrow}
        >
          <ChevronRight size={16} strokeWidth={2.4} aria-hidden />
        </button>
      )}
      {tabs.length > 1 && (
        <button
          type="button"
          onClick={onCloseAll}
          title="Close all tabs"
          className="mb-1 h-7 shrink-0 rounded-full border-2 border-ink bg-surface px-2.5 text-xs font-bold whitespace-nowrap"
        >
          Close all
        </button>
      )}
    </div>
  );
}
