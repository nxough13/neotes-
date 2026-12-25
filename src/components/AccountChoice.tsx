import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { chooseAccount, signOut } from "../lib/cloud";

const button =
  "min-h-10 rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";

type Props = { count: number; unsaved: number; maybeGone?: boolean };

/**
 * After signing in with a different account: asks what happens to the neotes the last one left on
 * this device. It cannot be waved away, because nothing syncs until there is an answer.
 */
export function AccountChoice({ count, unsaved, maybeGone = false }: Props) {
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);

  const run = (action: () => Promise<void>) => {
    setBusy(true);
    void action().finally(() => setBusy(false));
  };
  const one = count === 1;

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-6">
      <div
        aria-hidden
        className="fixed inset-0"
        style={{ background: "rgb(0 0 0 / 0.55)" }}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="account-title"
        aria-describedby="account-text"
        className="relative flex w-full max-w-sm flex-col gap-3 rounded-tile border-2 border-ink bg-surface p-5 text-sm text-ink outline-none"
      >
        <h2 id="account-title" className="font-display text-lg font-bold">
          Neotes from another account
        </h2>
        <p id="account-text">
          {one ? "1 neote" : `${count} neotes`} on this device{" "}
          {one ? "is" : "are"} from the account that was signed in here before
          {maybeGone ? ", which may have been removed" : ""}. What should happen
          to {one ? "it" : "them"}? Nothing syncs until you choose.
        </p>
        <button
          type="button"
          disabled={busy || (unsaved > 0 && !maybeGone)}
          onClick={() => run(() => chooseAccount("remove"))}
          className={`${button} bg-todo text-on-type`}
        >
          {maybeGone ? "Delete from this device" : "Remove from this device"}
          <span className="block font-normal">
            {maybeGone
              ? `${one ? "It" : "They"} may not be online anymore, so this could delete ${one ? "it" : "them"} for good.`
              : `${one ? "It stays" : "They stay"} in the other account.`}
          </span>
        </button>
        {unsaved > 0 && !maybeGone && (
          <p>
            <b>
              {unsaved === 1 ? "1 has changes" : `${unsaved} have changes`} that
              aren't in the other account yet
            </b>
            , so removing is off. To save them, sign out, sign in with the other
            account and wait until everything is synced.
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => chooseAccount("add"))}
          className={`${button} bg-surface`}
        >
          Add to this account
          <span className="block font-normal">
            Only if both accounts are yours.
          </span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run(signOut)}
          className={`${button} bg-surface`}
        >
          Sign out
        </button>
        <p>Passwords kept only on this device stay here and never sync.</p>
      </div>
    </div>,
    document.body,
  );
}
