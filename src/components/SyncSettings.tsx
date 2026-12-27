import { useEffect, useState, type FormEvent } from "react";
import {
  amAdmin,
  enterCode,
  sendSignInEmail,
  setPendingEmail,
  setSyncEnabled,
  useCloud,
  type Cloud,
} from "../lib/cloud";
import { SignOutChoice } from "./SignOutChoice";
import { AccountType } from "./AccountType";
import { endedText } from "./AccountEnded";
import { isTauri } from "@tauri-apps/api/core";
import { openWebsite } from "../lib/websites";

export const syncStatusText: Record<Cloud["status"], string> = {
  idle: "Waiting to sync",
  syncing: "Syncing",
  synced: "Everything is synced",
  offline: "Offline. Your neotes are saved here and will sync later.",
  error:
    "Could not sync. Your neotes are saved here, and Neotes will try again.",
};

const button = "h-10 rounded-button border-2 border-ink px-3 font-bold";

export function SyncSettings() {
  const cloud = useCloud();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState("");
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!cloud.email) return setAdmin(false);
    void amAdmin().then(setAdmin);
  }, [cloud.email]);

  if (!cloud.available) return null;

  const { pendingEmail } = cloud;
  const value = typed.trim();
  const ready = pendingEmail ? /^\d{6,10}$/.test(value) : value.includes("@");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    await (pendingEmail ? enterCode(value) : sendSignInEmail(value, name));
    setBusy(false);
    setTyped("");
  };

  return (
    <section>
      <h3 className="mb-1.5 font-medium">Sync</h3>
      {cloud.email ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm wrap-anywhere">
            Signed in as{" "}
            {cloud.name ? `${cloud.name} (${cloud.email})` : cloud.email}
          </p>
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
                {cloud.enabled
                  ? syncStatusText[cloud.status]
                  : "Off. Neotes stay only on this device."}
              </span>
            </span>
          </label>
          {cloud.enabled && <AccountType />}
          <button
            type="button"
            onClick={() => setAsking(true)}
            className={`${button} self-start bg-surface`}
          >
            Sign out
          </button>
          {cloud.problem && (
            <p role="alert" className="text-sm font-medium">
              {cloud.problem}
            </p>
          )}
          {admin && (
            <a
              href="/admin"
              onClick={(event) => {
                if (!isTauri()) return;
                event.preventDefault();
                void openWebsite("https://neotes.neotes.workers.dev/admin");
              }}
              className="self-start text-sm font-medium underline"
            >
              Open the admin dashboard
            </a>
          )}
          {asking && <SignOutChoice onClose={() => setAsking(false)} />}
        </div>
      ) : (
        <form
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-2"
        >
          {cloud.ended && !pendingEmail && (
            <p
              role="status"
              className="rounded-button border-2 border-ink bg-paper p-3 text-sm"
            >
              <b>{endedText[cloud.ended.kind].title}.</b>{" "}
              {endedText[cloud.ended.kind].text}
            </p>
          )}
          <p className="text-sm wrap-anywhere">
            {pendingEmail
              ? `We sent an email to ${pendingEmail}. Type the code from it here. If it has a link instead, click it on this device. Can't find it? Check your spam or junk folder, and mark it "Not spam" so the next one arrives in your inbox.`
              : "Sign in to get your neotes on your other devices too. Any email address works."}
          </p>
          {!pendingEmail && (
            <input
              type="text"
              autoComplete="name"
              aria-label="Your name (optional)"
              placeholder="Your name (optional)"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-10 min-w-0 rounded-button border-2 border-ink bg-paper px-3 outline-none"
            />
          )}
          <div className="flex gap-2">
            <input
              key={pendingEmail ? "code" : "email"}
              type="text"
              inputMode={pendingEmail ? "numeric" : "email"}
              autoComplete={pendingEmail ? "one-time-code" : "email"}
              aria-label={pendingEmail ? "Code" : "Email"}
              placeholder={pendingEmail ? "Code" : "you@example.com"}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className="h-10 min-w-0 flex-1 rounded-button border-2 border-ink bg-paper px-3 outline-none"
            />
            <button
              type="submit"
              disabled={busy || !ready}
              className={`${button} bg-todo text-on-type disabled:opacity-60`}
            >
              {busy ? "One moment" : pendingEmail ? "Sign in" : "Send code"}
            </button>
          </div>
          <p role="alert" className="text-sm font-medium">
            {cloud.problem}
          </p>
          {pendingEmail && (
            <button
              type="button"
              onClick={() => setPendingEmail(null)}
              className="h-9 self-start text-sm font-medium underline"
            >
              Send a new email or change the address
            </button>
          )}
        </form>
      )}
    </section>
  );
}
