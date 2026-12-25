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
/** The name typed at sign-up, until the sign-in finishes and it is saved to the account. */
const NAME_KEY = "neotes-signing-in-name";
const SEEN_KEY = "neotes-seen";
const SEEN_EVERY_MS = 10 * 60_000;
const SERVER = isTauri() ? "https://neotes.neotes.workers.dev" : "";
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
  /** The name on the account, if one was given. */
  name: string | null;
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
  name: null,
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
    void markSeen();
    const { user, access_token } = session;
    void readableNotes()
      .then((notes) => sendAlerts(notes, user.id, access_token))
      .catch((error) => console.error("Could not send alerts", error));
  } catch (error) {
    // The internet may be fine again already, and nothing else would say so.
    if (isTooSlow(error)) syncSoon(RETRY_MS);
    if (
      String((error as { message?: string })?.message).includes(
        "Account deactivated",
      )
    ) {
      set({ status: "error", problem: DEACTIVATED });
    } else if (error instanceof OtherAccount) {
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

const DEACTIVATED =
  "This account was deactivated, so it can't sync. Your neotes are still on this device.";

/** Tells the server this person is still around, for the admin page. Not more than every 10 minutes. */
async function markSeen() {
  const last = Number(localStorage.getItem(SEEN_KEY)) || 0;
  if (Date.now() - last < SEEN_EVERY_MS) return;
  const { data, error } = await supabase!.rpc("seen");
  if (error) return; // An older server without the admin part, or offline.
  if (data === false) set({ status: "error", problem: DEACTIVATED });
  else localStorage.setItem(SEEN_KEY, String(Date.now()));
}

/** Saves the name typed at sign-up to the account, once the sign-in is done. */
async function saveTypedName() {
  const name = localStorage.getItem(NAME_KEY);
  if (!name) return;
  const { error } = await supabase!.auth.updateUser({ data: { name } });
  if (!error) {
    localStorage.removeItem(NAME_KEY);
    set({ name });
  }
}

function changeSession(next: Session | null) {
  const changedPerson = next?.user.id !== session?.user.id;
  session = next;
  if (!changedPerson) return;
  if (next) setPendingEmail(null);
  localStorage.removeItem(SEEN_KEY);
  const name = next?.user.user_metadata?.name;
  set({
    email: next?.user.email ?? null,
    name: typeof name === "string" && name.trim() ? name.trim() : null,
    status: "idle",
    problem: null,
    otherAccount: null,
  });
  // Not inside this callback: Supabase waits for it to finish.
  setTimeout(async () => {
    await supabase!.removeAllChannels();
    if (!session) return;
    void saveTypedName();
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
export async function sendSignInEmail(email: string, name = "") {
  set({ problem: null });
  const typedName = name.trim().slice(0, 60);
  if (typedName) localStorage.setItem(NAME_KEY, typedName);
  else localStorage.removeItem(NAME_KEY);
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

/** Changes the name on the account. Empty removes it. */
export async function setName(name: string) {
  const value = name.trim().slice(0, 60);
  const { error } = await supabase!.auth.updateUser({
    data: { name: value || null },
  });
  if (error) throw new Error(explain(error));
  set({ name: value || null });
}

export type Person = {
  id: string;
  email: string;
  name: string | null;
  joined: string;
  last_active: string | null;
  deactivated: boolean;
  admin: boolean;
};

/** Whether the person signed in may open the admin page. The server decides. */
export async function amAdmin() {
  if (!session) return false;
  const { data, error } = await supabase!.rpc("is_admin");
  return !error && data === true;
}

const adminServer = async (path: string, body: object) => {
  const response = await fetch(`${SERVER}/api/admin/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session?.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await response.text());
  return response;
};

/** Everyone, with today's AI uses. Only for the admin: the server refuses anyone else. */
export async function adminPeople() {
  const { data, error } = await supabase!.rpc("admin_people");
  if (error) throw new Error(error.message);
  const ai = await adminServer("ai", {})
    .then(
      (response) =>
        response.json() as Promise<{
          counts: Record<string, number>;
          perDay: number;
        }>,
    )
    .catch(() => ({ counts: {}, perDay: 10 }));
  return { people: data as Person[], ai };
}

export async function adminSetActive(person: string, active: boolean) {
  const { error } = await supabase!.rpc("admin_set_active", { person, active });
  if (error) throw new Error(error.message);
}

export async function adminRemove(person: string) {
  const { error } = await supabase!.rpc("admin_remove", { person });
  if (error) throw new Error(error.message);
  // Alerts, phones and AI counts kept on the Cloudflare side.
  await adminServer("forget", { user: person }).catch(console.error);
}
