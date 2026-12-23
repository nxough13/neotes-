import { useEffect } from "react";
import { AI_PER_DAY, refreshLeft, resetTime, setAiOn, useAi } from "../lib/ai";
import { useCloud } from "../lib/cloud";

const button =
  "rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";

/** Settings: AI help is off until turned on here. */
export function AiSettings() {
  const { on, left } = useAi();
  const cloud = useCloud();

  useEffect(() => {
    if (on && cloud.email) void refreshLeft();
  }, [on, cloud.email]);

  return (
    <section>
      <h3 className="mb-1 font-medium">AI help</h3>
      <p className="mb-2 text-sm">
        Fix grammar and Tidy up, from the sparkle button at the top of a neote. They work in
        English, Tagalog and Taglish, and nothing changes until you pick what to
        use. Everyone signed in gets {AI_PER_DAY} uses a day. Your text goes to
        Cloudflare's AI only to get the answer, and is not kept. Passwords are
        never sent.
      </p>
      <button
        type="button"
        aria-pressed={on}
        onClick={() => setAiOn(!on)}
        className={`${button} ${on ? "bg-surface" : "bg-todo text-on-type"}`}
      >
        {on ? "Turn off" : "Turn on"}
      </button>
      {on && !cloud.email && (
        <p className="mt-1.5 text-sm font-bold">Sign in under Sync first.</p>
      )}
      {on && cloud.email && left !== null && (
        <p className="mt-1.5 text-sm">
          {left} of {AI_PER_DAY} uses left today. They start again at{" "}
          {resetTime()}.
        </p>
      )}
    </section>
  );
}
