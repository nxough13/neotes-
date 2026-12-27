import { useEffect, useState } from "react";
import {
  AI_PER_DAY,
  refreshLeft,
  resetTime,
  setAiOn,
  setOwnKey,
  useAi,
} from "../lib/ai";
import { useCloud } from "../lib/cloud";
import { usePrivate } from "../lib/privateAccount";

const button =
  "rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";
const field =
  "w-full rounded-button border-2 border-ink bg-paper px-3 py-2 text-sm";

/** Settings: AI help is off until turned on here. */
export function AiSettings() {
  const { on, left, own } = useAi();
  const cloud = useCloud();
  const { held } = usePrivate();
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (on && cloud.email) void refreshLeft();
  }, [on, cloud.email]);

  return (
    <section>
      <h3 className="mb-1 font-medium">AI help</h3>
      <p className="mb-2 text-sm">
        Fix grammar and Tidy up, from the sparkle button at the top of a neote.
        They work in English, Tagalog and Taglish, and nothing changes until you
        pick what to use. Everyone signed in gets {AI_PER_DAY} uses a day. Your
        text goes to Cloudflare's AI only to get the answer, and is not kept.
        Passwords are never sent.
      </p>
      <button
        type="button"
        aria-pressed={on}
        onClick={() => (!on && held ? setAsking(true) : setAiOn(!on))}
        className={`${button} ${on ? "bg-surface" : "bg-todo text-on-type"}`}
      >
        {on ? "Turn off" : "Turn on"}
      </button>
      {on && !own && !cloud.email && (
        <p className="mt-1.5 text-sm font-bold">
          Sign in under Sync first, or add your own key below.
        </p>
      )}
      {on && !own && cloud.email && left !== null && (
        <p className="mt-1.5 text-sm">
          {left} of {AI_PER_DAY} uses left today. They start again at{" "}
          {resetTime()}.
        </p>
      )}
      {asking && (
        <div
          role="alertdialog"
          aria-labelledby="ai-private-title"
          className="mt-2 flex flex-col gap-2 rounded-button border-2 border-ink bg-paper p-3 text-sm"
        >
          <h4 id="ai-private-title" className="font-bold">
            Turn on AI help?
          </h4>
          <p>
            AI help isn't covered by the encryption. The text you use it on
            passes through the Neotes server in readable form.
          </p>
          <ul className="list-disc pl-5">
            <li>It's sent only when you use AI help</li>
            <li>Sort also sends your neote titles</li>
            <li>The Neotes server doesn't save it</li>
            <li>What's inside Passwords neotes is never sent</li>
          </ul>
          <div className="flex gap-2 self-end">
            <button
              type="button"
              onClick={() => setAsking(false)}
              className={`${button} bg-surface`}
            >
              Not now
            </button>
            <button
              type="button"
              onClick={() => {
                setAsking(false);
                setAiOn(true);
              }}
              className={`${button} bg-todo text-on-type`}
            >
              Turn on
            </button>
          </div>
        </div>
      )}
      {on && <OwnKeyForm />}
    </section>
  );
}

/** A person's own Cloudflare or Gemini key, for more than the shared uses. */
function OwnKeyForm() {
  const { own } = useAi();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<"gemini" | "cloudflare">("gemini");
  const [key, setKey] = useState("");
  const [account, setAccount] = useState("");

  if (own)
    return (
      <div className="mt-3 rounded-button border-2 border-ink p-2.5 text-sm">
        <p className="mb-2">
          Using your own {own.provider === "gemini" ? "Gemini" : "Cloudflare"}{" "}
          key, so the {AI_PER_DAY} a day don't apply. It stays on this device:
          it is not synced and not put in backups.
          {own.provider === "gemini" &&
            " Free Gemini keys let Google use your text to improve its products."}
        </p>
        <button
          type="button"
          onClick={() => setOwnKey(null)}
          className={`${button} bg-surface py-1`}
        >
          Remove my key
        </button>
      </div>
    );

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 block text-sm font-bold underline"
      >
        Use your own AI key
      </button>
    );

  const ready = key.trim() && (provider === "gemini" || account.trim());
  return (
    <form
      className="mt-3 flex flex-col gap-2 rounded-button border-2 border-ink p-2.5 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        setOwnKey(
          provider === "gemini"
            ? { provider, key: key.trim() }
            : { provider, key: key.trim(), account: account.trim() },
        );
      }}
    >
      <p>
        With your own key, AI help isn't limited to {AI_PER_DAY} a day and works
        without signing in. The key is kept on this device only. Each time, it
        goes through the Neotes server to reach the AI, and isn't kept there.
      </p>
      <div role="radiogroup" aria-label="Which AI" className="flex gap-2">
        {(["gemini", "cloudflare"] as const).map((one) => (
          <button
            key={one}
            type="button"
            role="radio"
            aria-checked={provider === one}
            onClick={() => setProvider(one)}
            className={`${button} py-1 ${provider === one ? "bg-todo text-on-type" : "bg-surface"}`}
          >
            {one === "gemini" ? "Gemini" : "Cloudflare"}
          </button>
        ))}
      </div>
      {provider === "gemini" ? (
        <p>
          Get a free key at aistudio.google.com, under Get API key. You must be
          18 or older. Free keys let Google use your text to improve its
          products.
        </p>
      ) : (
        <p>
          In your Cloudflare dashboard, copy your Account ID, then make an API
          token under My Profile, API Tokens, with the Workers AI template.
        </p>
      )}
      {provider === "cloudflare" && (
        <label className="flex flex-col gap-1">
          Account ID
          <input
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            className={field}
          />
        </label>
      )}
      <label className="flex flex-col gap-1">
        {provider === "gemini" ? "Gemini API key" : "API token"}
        <input
          type="password"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={field}
        />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!ready}
          className={`${button} bg-todo text-on-type`}
        >
          Save key
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={`${button} bg-surface`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
