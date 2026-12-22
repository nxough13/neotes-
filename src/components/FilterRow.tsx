import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = { options: string[]; value: string; onPick: (name: string) => void };

/** One row of filters that scrolls sideways and never wraps. */
export function FilterRow({ options, value, onPick }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = () => {
    // The observer can still report once the row has gone.
    if (!row.current) return;
    const { scrollLeft, clientWidth, scrollWidth } = row.current;
    const next = { left: scrollLeft > 1, right: scrollLeft + clientWidth < scrollWidth - 1 };
    setMore((now) => (now.left === next.left && now.right === next.right ? now : next));
  };

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row.current!);
    return () => observer.disconnect();
  }, [options.length]);

  const slide = (step: number) =>
    row.current!.scrollBy({ left: step * row.current!.clientWidth * 0.7, behavior: "smooth" });

  // A mouse wheel only turns up and down.
  const onWheel = (event: React.WheelEvent) => {
    if (!event.deltaX) row.current!.scrollLeft += event.deltaY;
  };

  const arrow =
    "grid size-8 shrink-0 place-items-center rounded-full transition-opacity disabled:opacity-30";

  return (
    <div className="flex shrink-0 items-center gap-1 px-2 pt-3 pb-2.5">
      <button
        type="button"
        aria-label="Filters to the left"
        disabled={!more.left}
        onClick={() => slide(-1)}
        className={arrow}
      >
        <ChevronLeft size={18} strokeWidth={2.4} aria-hidden />
      </button>
      <div
        ref={row}
        role="group"
        aria-label="Show"
        onScroll={measure}
        onWheel={onWheel}
        style={{
          maskImage: `linear-gradient(to right, ${more.left ? "transparent" : "#000"}, #000 28px calc(100% - 28px), ${more.right ? "transparent" : "#000"})`,
        }}
        className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]"
      >
        {options.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === value}
            onClick={(event) => {
              onPick(name);
              event.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
            }}
            className={`h-9 shrink-0 rounded-full border-2 border-ink px-3 text-sm font-bold ${
              name === value ? "bg-ink text-surface" : "bg-surface"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label="Filters to the right"
        disabled={!more.right}
        onClick={() => slide(1)}
        className={`${arrow} border-2 border-ink`}
      >
        <ChevronRight size={16} strokeWidth={2.4} aria-hidden />
      </button>
    </div>
  );
}
