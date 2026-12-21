import { Check } from "lucide-react";

type Props = { on: boolean; label: string; onClick: () => void; small?: boolean };

export function TickBox({ on, label, onClick, small }: Props) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`grid shrink-0 place-items-center rounded-button ${small ? "h-5 w-4" : "size-9"}`}
    >
      <TickMark on={on} small={small} />
    </button>
  );
}

/** Only the box, for inside another button. */
export function TickMark({ on, small }: { on: boolean; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid place-items-center rounded-[5px] border-2 ${small ? "size-4 border-on-type" : "size-5 border-ink"} ${
        on ? "bg-todo text-on-type" : small ? "bg-white" : "bg-surface"
      }`}
    >
      {on && <Check size={small ? 10 : 13} strokeWidth={4} />}
    </span>
  );
}
