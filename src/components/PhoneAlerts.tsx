import { useState } from "react";
import { signInToken, useCloud } from "../lib/cloud";
import { turnOffPush, turnOnPush, usePushState } from "../lib/push";

/** Settings, phone app only: reminders and class alerts even when Neotes is closed. */
export function PhoneAlerts() {
  const state = usePushState();
  const cloud = useCloud();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (state === "unavailable") return null;

  const toggle = async () => {
    const token = signInToken();
    if (!token) return;
    setBusy(true);
    setProblem(null);
    try {
      await (state === "on" ? turnOffPush(token) : turnOnPush(token));
    } catch (error) {
      console.error(error);
      setProblem("Could not change it. Check the internet and try again.");
    }
    setBusy(false);
  };

  return (
    <section>
      <h3 className="mb-1 font-medium">Notifications on this phone</h3>
      <p className="mb-2 text-sm">
        To-do reminders, and alerts 30 minutes before classes for schedules that
        have them on, even when Neotes is closed. Archived neotes stay quiet.
      </p>
      {!cloud.email ? (
        <p className="text-sm font-bold">Sign in under Sync first.</p>
      ) : state === "blocked" ? (
        <p role="alert" className="text-sm font-bold">
          Notifications are blocked for Neotes. Allow them in the phone's
          settings for Neotes, then come back here.
        </p>
      ) : (
        <button
          type="button"
          disabled={busy}
          aria-pressed={state === "on"}
          onClick={() => void toggle()}
          className={`rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50 ${
            state === "on" ? "bg-surface" : "bg-todo text-on-type"
          }`}
        >
          {busy ? "One moment…" : state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
      {state === "on" && (
        <p className="mt-1.5 text-sm">
          On. Alerts may come up to a minute late.
        </p>
      )}
      {problem && (
        <p role="alert" className="mt-1.5 text-sm font-bold">
          {problem}
        </p>
      )}
    </section>
  );
}
