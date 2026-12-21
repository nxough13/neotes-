import { useState, type FormEvent } from "react";
import { sendSignInLink, setSyncEnabled, signOut, useCloud, type Cloud } from "../lib/cloud";

const statusText: Record<Cloud["status"], string> = {
  idle: "Waiting to sync",
  syncing: "Syncing",
  synced: "Everything is synced",
  offline: "Offline. Your notes are saved here and will sync later.",
  error: "Could not sync. Your notes are saved here, and Neotes will try again.",
};

const button = "h-10 rounded-button border-2 border-ink px-3 font-bold";

export function SyncSettings() {
  const cloud = useCloud();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (!cloud.available) return null;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    const problem = await sendSignInLink(email.trim());
    setSending(false);
    setProblem(problem);
    setSentTo(problem ? null : email.trim());
  };

  return (
    <section>
      <h3 className="mb-1.5 font-medium">Sync</h3>
      {cloud.email ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm wrap-anywhere">Signed in as {cloud.email}</p>
          <label className="flex items-center gap-3 font-medium">
            <input
              type="checkbox"
              checked={cloud.enabled}
              onChange={(event) => setSyncEnabled(event.target.checked)}
              className="size-5 accent-accent"
            />
            <span>
              Sync this device
              <span role="status" className="block text-sm font-normal">
                {cloud.enabled ? statusText[cloud.status] : "Off. Notes stay only on this device."}
              </span>
            </span>
          </label>
          <button type="button" onClick={() => void signOut()} className={`${button} self-start bg-surface`}>
            Sign out
          </button>
        </div>
      ) : (
        <form onSubmit={(event) => void send(event)} className="flex flex-col gap-2">
          <p className="text-sm">Sign in to get your notes on your other devices too.</p>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="email"
              autoComplete="email"
              aria-label="Email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-10 min-w-0 flex-1 rounded-button border-2 border-ink bg-paper px-3 outline-none"
            />
            <button
              type="submit"
              disabled={sending || !email.includes("@")}
              className={`${button} bg-todo text-on-type disabled:opacity-60`}
            >
              {sending ? "Sending" : "Email me a link"}
            </button>
          </div>
          <p role="status" className="text-sm">
            {problem ??
              cloud.problem ??
              (sentTo && `Link sent to ${sentTo}. Keep Neotes open, and click the link on this device.`)}
          </p>
        </form>
      )}
    </section>
  );
}
