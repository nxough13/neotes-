import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

type Props = {
  title: string;
  text: string;
  confirm: string;
  /** The safe choice. "Keep" unless given. */
  cancel?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/** A small pop-up in the middle of the window that asks before something cannot be undone. */
export function ConfirmPopup({
  title,
  text,
  confirm,
  cancel = "Keep",
  onConfirm,
  onCancel,
}: Props) {
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The safe choice gets the focus, so Enter does not delete by accident.
    keep.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  // On the body, so a tile's own size or movement cannot squeeze or move it.
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-6">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
        onClick={onCancel}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-text"
        className="relative w-full max-w-xs rounded-tile border-2 border-ink bg-surface p-5 text-ink"
      >
        <h2 id="confirm-title" className="text-lg font-bold">
          {title}
        </h2>
        <p id="confirm-text" className="mt-1 text-sm">
          {text}
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2 font-medium">
          <button
            ref={keep}
            type="button"
            onClick={onCancel}
            className="h-10 rounded-button border-2 border-ink px-4"
          >
            {cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-10 rounded-button border-2 border-ink bg-accent px-4 text-on-type"
          >
            {confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
