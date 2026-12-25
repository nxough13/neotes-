import { useState } from "react";
import { signInToken, useCloud } from "../lib/cloud";
import { turnOffPush, turnOnPush, usePushState } from "../lib/push";
import { setAndroidAlerts, useAndroidAlerts } from "../lib/androidAlerts";
import { android } from "../lib/platform";

/** Settings, phone app only: reminders and class alerts even when Neotes is closed. */
export function PhoneAlerts() {
  return android ? <AndroidAlerts /> : <WebAlerts />;
}

/** The Android app sets its alerts on the phone: no sign-in or internet needed. */
function AndroidAlerts() {
  const on = useAndroidAlerts();
  const [problem, setProblem] = useState(false);
  return (
    <section>
      <h3 className="mb-1 font-medium">Notifications on this phone</h3>
      <p className="mb-2 text-sm">
        To-do reminders, and alerts 30 minutes before classes for schedules that
        have them on, even when Neotes is closed. Archived neotes stay quiet.
      </p>
      <button
        type="button"
        aria-pressed={on}
        onClick={() =>
          void setAndroidAlerts(!on).then((done) => setProblem(!done))
        }
        className={`rounded-button border-2 border-ink px-3 py-2 font-bold ${
          on ? "bg-surface" : "bg-todo text-on-type"
        }`}
      >
        {on ? "Turn off" : "Turn on"}
      </button>
      {problem && (
        <p role="alert" className="mt-1.5 text-sm font-bold">
          Notifications are blocked for Neotes. Allow them in the phone's
          settings for Neotes, then come back here.
        </p>
      )}
      <p className="mt-1.5 text-sm">
        Moved here from the Neotes web app? Turn off its notifications there, or
        each alert comes twice.
      </p>
    </section>
  );
}

function WebAlerts() {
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
      {cloud.email && state === "on" && (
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
