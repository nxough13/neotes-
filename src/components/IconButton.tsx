import type { LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  pressed?: boolean;
};

export function IconButton({ icon: Icon, label, onClick, pressed }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className={`grid size-9 shrink-0 place-items-center rounded-button border-2 border-ink shadow-pressed transition-[translate,box-shadow] duration-100 active:translate-0.5 active:shadow-none ${
        pressed ? "bg-todo text-on-type" : "bg-surface"
      }`}
    >
      <Icon size={18} strokeWidth={2.4} aria-hidden />
    </button>
  );
}
