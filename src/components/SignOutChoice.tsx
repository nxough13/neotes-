import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAi } from "../lib/ai";
import { autoBackupCount } from "../lib/autoBackup";
import { signOut, signOutAndRemove, signOutCheck } from "../lib/cloud";
import { clearLeftovers } from "../lib/leftovers";
import { usePrivate } from "../lib/privateAccount";

const button =
  "min-h-10 rounded-button border-2 border-ink px-3 py-2 text-left font-bold disabled:opacity-50";

/**
 * Signing out asks what happens to the neotes on this device. Remove takes them off (they stay
 * online); Keep leaves them here, not syncing, as signing out always did.
 */
export function SignOutChoice({ onClose }: { onClose: () => void }) {
  const [check, setCheck] = useState<{
    unsent: number;
    deviceOnly: number;
  } | null>(null);
  const [alsoDeviceOnly, setAlsoDeviceOnly] = useState(false);
  const [backups, setBackups] = useState(0);
  const [alsoBackups, setAlsoBackups] = useState(false);
  const { own } = useAi();
  const { held: privateHere } = usePrivate();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // Once, when the question opens. The check syncs, and a sync draws this again, so tied to
  // anything that changes then it would go round and round.
  useEffect(() => {
    box.current?.focus();
    signOutCheck()
      .then(setCheck)
      .catch(() => setCheck({ unsent: 0, deviceOnly: 0 }));
    autoBackupCount().then(setBackups).catch(console.error);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const unsentText = (count: number) =>
    `${count === 1 ? "1 neote has changes" : `${count} neotes have changes`} that aren't online yet, so removing could lose them. Check your internet and try again, or choose Keep.`;

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const unsent = await signOutAndRemove(alsoDeviceOnly, alsoBackups);
      if (unsent) {
        setCheck((now) => now && { ...now, unsent });
        setProblem(unsentText(unsent));
      } else {
        clearLeftovers();
        onClose();
      }
    } catch (error) {
      console.error(error);
      setProblem(
        alsoBackups
          ? "Could not remove everything. Your neotes are still here, and you are still signed in. Some daily backups may be deleted already."
          : "Could not remove them. Nothing was removed, and you are still signed in.",
      );
    }
    setBusy(false);
  };

  const keep = async () => {
    setBusy(true);
    await signOut().catch(console.error);
    setBusy(false);
    onClose();
  };

  const deviceOnly = check?.deviceOnly ?? 0;

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-6">
      <div
        aria-hidden
        className="fixed inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
        onClick={busy ? undefined : onClose}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="signout-title"
        aria-describedby="signout-text"
        className="relative flex w-full max-w-sm flex-col gap-3 rounded-tile border-2 border-ink bg-surface p-5 text-sm text-ink outline-none"
      >
        <h2 id="signout-title" className="font-display text-lg font-bold">
          Sign out
        </h2>
        <p id="signout-text">
          What about the neotes on this device? They stay in your account either
          way.
        </p>

        {!check ? (
          <p role="status">Saving your latest changes online…</p>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || check.unsent > 0}
              onClick={() => void remove()}
              className={`${button} bg-todo text-on-type`}
            >
              {busy ? "One moment…" : "Remove from this device"}
              <span className="block font-normal">
                {privateHere
                  ? "To open them here again, you'll need your recovery code or another approved device, not only your email."
                  : "Signing in again brings them back."}{" "}
                For a phone or computer that isn't yours.
                {own && " Your own AI key is removed too."}
              </span>
            </button>
            {backups > 0 && (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={alsoBackups}
                  disabled={busy}
                  onChange={(event) => setAlsoBackups(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                />
                <span>
                  Also delete the{" "}
                  {backups === 1 ? "daily backup" : `${backups} daily backups`}{" "}
                  in Documents, Neotes backups. <b>This can't be undone.</b>{" "}
                  Anyone who uses this computer can read them. Backups you saved
                  yourself stay.
                </span>
              </label>
            )}
            {deviceOnly > 0 && (
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={alsoDeviceOnly}
                  disabled={busy}
                  onChange={(event) => setAlsoDeviceOnly(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                />
                <span>
                  Also delete the{" "}
                  {deviceOnly === 1
                    ? "password neote saved only on this device"
                    : `${deviceOnly} password neotes saved only on this device`}
                  . <b>This can't be undone.</b> Left unchecked, they stay here,
                  locked with your PIN.
                </span>
              </label>
            )}
            {(problem || check.unsent > 0) && (
              <p role="alert" className="font-bold">
                {problem ?? unsentText(check.unsent)}
              </p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void keep()}
              className={`${button} bg-surface`}
            >
              Keep on this device
              <span className="block font-normal">
                You can still open them, but they don't sync until you sign in
                again.
              </span>
            </button>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="min-h-10 self-end rounded-button px-3 font-medium disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
}
