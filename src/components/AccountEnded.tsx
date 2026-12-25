import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { closeEndedMessage, type Ended } from "../lib/cloud";

export const endedText: Record<Ended["kind"], { title: string; text: string }> =
  {
    deactivated: {
      title: "Your account is deactivated",
      text: "Your neotes are still on this device, but they won't sync. If the admin turns your account back on, sign in again to sync.",
    },
    removed: {
      title: "This account was removed",
      text: "Your neotes are still on this device, but they're no longer online. You can keep using them here, or sign in to put them in an account.",
    },
    signedOut: {
      title: "You were signed out",
      text: "Your account may have been deactivated or removed. Your neotes are still on this device, but they won't sync until you sign in again.",
    },
  };

/** Says why syncing stopped: the admin deactivated or removed the account. */
export function AccountEnded({ ended }: { ended: Ended }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const { title, text } = endedText[ended.kind];

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-6">
      <div
        aria-hidden
        className="fixed inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
        onClick={closeEndedMessage}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ended-title"
        aria-describedby="ended-text"
        className="relative flex w-full max-w-sm flex-col gap-3 rounded-tile border-2 border-ink bg-surface p-5 text-sm text-ink outline-none"
      >
        <h2 id="ended-title" className="font-display text-lg font-bold">
          {title}
        </h2>
        {ended.email && (
          <p className="wrap-anywhere opacity-75">{ended.email}</p>
        )}
        <p id="ended-text">{text}</p>
        <button
          type="button"
          onClick={closeEndedMessage}
          className="min-h-10 self-end rounded-button border-2 border-ink bg-todo px-4 font-bold text-on-type"
        >
          OK
        </button>
      </div>
    </div>,
    document.body,
  );
}
