import { useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createClient, type Session } from "@supabase/supabase-js";
import { liveQuery } from "dexie";
import { SUPABASE_KEY, SUPABASE_URL } from "./cloudConfig";
import { db, type Note } from "./db";
import { sendAlerts } from "./push";
import {
  deviceOnlyCount,
  OtherAccount,
  removeLocalCopy,
  switchAccount,
  unsentCount,
  sync,
  type Remote,
  type Row,
} from "./sync";
import { readableNotes } from "./readable";
import { fetchInTime, isTooSlow } from "./fetchInTime";
import { android, desktop } from "./platform";

const ENABLED_KEY = "neotes-sync";
const PENDING_KEY = "neotes-signing-in";
const LAST_KEY = "neotes-last-synced";
const PAUSE_MS = 2000;
const CHECK_EVERY_MS = 5 * 60_000;
const PAGE = 200;
/** After a connection that hung. */
const RETRY_MS = 10_000;

export type Cloud = {
  /** False until a Supabase project is filled in, in cloudConfig.ts. */
  available: boolean;
  email: string | null;
  /** Where a sign-in email was sent, until it is used. Kept, because people close the app. */
  pendingEmail: string | null;
  enabled: boolean;
  status: "idle" | "syncing" | "synced" | "offline" | "error";
  /** Something to tell the person, such as why signing in failed. */
  problem: string | null;
  /** When this device last finished a sync, in milliseconds. */
  lastSynced: number | null;
  /** Set while the neotes here belong to another account. Nothing syncs until the person chooses. */
  otherAccount: { count: number; unsaved: number } | null;
};

let state: Cloud = {
  available: Boolean(SUPABASE_URL && SUPABASE_KEY),
  email: null,
  pendingEmail: localStorage.getItem(PENDING_KEY),
  enabled: localStorage.getItem(ENABLED_KEY) !== "off",
  status: "idle",
  problem: null,
  lastSynced: Number(localStorage.getItem(LAST_KEY)) || null,
  otherAccount: null,
};
const listeners = new Set<() => void>();

function set(changes: Partial<Cloud>) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}

export function useCloud() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

const supabase = state.available
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: "pkce" },
      global: { fetch: fetchInTime },
    })
  : null;

let session: Session | null = null;

const remote: Remote = {
  async changesAfter(rev) {
    const { data } = await supabase!
      .from("notes")
      .select("id, rev, data")
      .gt("rev", rev)
      .order("rev")
      .limit(PAGE)
      .throwOnError();
    return data as Row[];
  },
  async save(id, data, baseRev) {
    const { data: result } = await supabase!
      .rpc("save_note", { note_id: id, note: data, base_rev: baseRev })
      .single()
      .throwOnError();
    return result as { saved: boolean; rev: number; data: Note | null };
  },
};

const isOffline = (error: unknown) =>
  !navigator.onLine ||
  isTooSlow(error) ||
  String(error).includes("Failed to fetch");

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;

function syncSoon(delay = PAUSE_MS) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

/**
 * Brings this device up to date now. A copy of Neotes in the background waits until it is shown
 * again: a phone freezes background pages, and one frozen while writing would hold up the copy
 * that is in front, so what is typed there would not save.
 */
export async function syncNow() {
  if (!session || !state.enabled) return;
  if (document.visibilityState === "hidden") {
    return;
  }
  if (running) {
    again = true;
    return;
  }
  running = true;
  set({ status: "syncing" });
  try {
    await sync(remote, session.user.id);
    const lastSynced = Date.now();
    localStorage.setItem(LAST_KEY, String(lastSynced));
    set({ status: "synced", problem: null, lastSynced, otherAccount: null });
    // Reminders for phones. A problem here never makes the sync look failed.
    const { user, access_token } = session;
    void readableNotes()
      .then((notes) => sendAlerts(notes, user.id, access_token))
      .catch((error) => console.error("Could not send alerts", error));
  } catch (error) {
    // The internet may be fine again already, and nothing else would say so.
    if (isTooSlow(error)) syncSoon(RETRY_MS);
    if (error instanceof OtherAccount) {
      const { count, unsaved } = error;
      set({ status: "idle", otherAccount: session && { count, unsaved } });
    } else {
      // Notes are safe on this device, and the next sync picks up where this one stopped.
      console.error("Could not sync", error);
      set({ status: isOffline(error) ? "offline" : "error" });
    }
  }
  running = false;
  if (again) {
    again = false;
    syncSoon();
  }
}

function changeSession(next: Session | null) {
  const changedPerson = next?.user.id !== session?.user.id;
  session = next;
  if (!changedPerson) return;
  if (next) setPendingEmail(null);
  set({
    email: next?.user.email ?? null,
    status: "idle",
    problem: null,
    otherAccount: null,
  });
  // Not inside this callback: Supabase waits for it to finish.
  setTimeout(async () => {
    await supabase!.removeAllChannels();
    if (!session) return;
    supabase!
      .channel("notes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notes" },
        () => syncSoon(300),
      )
      .subscribe();
    syncSoon(0);
  });
}

/** Call once, when Neotes starts. */
export function startCloud() {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((_event, next) => changeSession(next));
  if (isTauri()) {
    listen<string>(
      "sign-in",
      (event) => void finishSignIn(event.payload),
    ).catch(console.error);
  }
  liveQuery(() => db.notes.toArray()).subscribe({
    next: () => syncSoon(),
    error: console.error,
  });
  window.addEventListener("online", () => syncSoon(0));
  window.addEventListener("focus", () => syncSoon(0));
  // Back in front, as when switching back to Neotes on a phone.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    syncSoon(0);
  });
  setInterval(() => syncSoon(0), CHECK_EVERY_MS);
}

/** The sign-in token, for the alert server. Null when signed out. */
export const signInToken = () => session?.access_token ?? null;

export function setPendingEmail(email: string | null) {
  if (email) localStorage.setItem(PENDING_KEY, email);
  else localStorage.removeItem(PENDING_KEY);
  set({ pendingEmail: email, problem: null });
}

function explain(error: {
  message: string;
  code?: string;
  status?: number;
}): string {
  if (isOffline(error))
    return "Could not reach the internet. Check your connection.";
  if (error.code === "otp_expired") {
    return "That code or link is wrong, too old, or was already used. Send a new email to try again.";
  }
  if (error.status === 429)
    return "Too many tries for now. Wait a while, then try again.";
  return error.message;
}

/** Sends an email with a code, or a link while the project still uses Supabase's own emails. */
export async function sendSignInEmail(email: string) {
  set({ problem: null });
  try {
    // A link opens in the browser, which hands the sign-in over to this address.
    // On Android the 6-digit code is the way in; a link opens the web app.
    const emailRedirectTo = desktop
      ? await invoke<string>("sign_in_wait")
      : android
        ? "https://neotes.neotes.workers.dev"
        : window.location.origin;
    const { error } = await supabase!.auth.signInWithOtp({
      email,
      options: { emailRedirectTo },
    });
    if (error) set({ problem: explain(error) });
    else setPendingEmail(email);
  } catch (error) {
    set({ problem: String(error) });
  }
}

/** The code can come from an email that was opened on any device. */
export async function enterCode(token: string) {
  set({ problem: null });
  const { error } = await supabase!.auth.verifyOtp({
    email: state.pendingEmail!,
    token,
    type: "email",
  });
  if (error) set({ problem: explain(error) });
}

/** `query` is what came after the "?" in the address the link led to. */
async function finishSignIn(query: string) {
  const params = new URLSearchParams(query);
  const code = params.get("code");
  if (!code) {
    set({
      problem: explain({
        message: params.get("error_description") ?? "That link did not work.",
        code: params.get("error_code") ?? undefined,
      }),
    });
    return;
  }
  const { error } = await supabase!.auth.exchangeCodeForSession(code);
  if (error) set({ problem: explain(error) });
}

export async function signOut() {
  // Only here. Other devices stay signed in.
  await supabase!.auth.signOut({ scope: "local" });
}

/** What to do with another account's neotes on this device. See switchAccount. */
export async function chooseAccount(choice: "add" | "remove") {
  if (!session) return;
  try {
    await switchAccount(session.user.id, choice);
    set({ otherAccount: null });
  } catch (error) {
    // Something changed meanwhile. The sync below looks again and asks again.
    console.error(error);
  }
  await syncNow();
}

export function setSyncEnabled(enabled: boolean) {
  localStorage.setItem(ENABLED_KEY, enabled ? "on" : "off");
  set({ enabled, status: "idle", otherAccount: null });
  if (enabled) syncSoon(0);
}

/** What the sign-out question needs to know: changes not online yet, and phone-only passwords. */
export async function signOutCheck() {
  // A sync that is running finishes first; then one more sends anything left.
  for (let wait = 0; running && wait < 50; wait++)
    await new Promise((done) => setTimeout(done, 200));
  if (session && state.enabled && !state.otherAccount) await syncNow();
  return { unsent: await unsentCount(), deviceOnly: await deviceOnlyCount() };
}

/**
 * Signs out and takes the neotes off this device. They stay online, so signing in again brings
 * them back. Returns how many are not online yet when it refuses, else 0.
 */
export async function signOutAndRemove(alsoDeviceOnly: boolean) {
  const { unsent } = await signOutCheck();
  if (unsent) return unsent;
  try {
    await removeLocalCopy(alsoDeviceOnly);
  } catch (error) {
    if (error instanceof OtherAccount) return error.unsaved;
    throw error;
  }
  await signOut();
  return 0;
}
