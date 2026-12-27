import { useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createClient, type Session } from "@supabase/supabase-js";
import { liveQuery } from "dexie";
import { SUPABASE_KEY, SUPABASE_URL } from "./cloudConfig";
import { db, type Note } from "./db";
import { deleteAutoBackups } from "./autoBackup";
import { leavePush, rejoinPush, sendAlerts } from "./push";
import {
  deviceOnlyCount,
  markAccountGone,
  OtherAccount,
  removeLocalCopy,
  switchAccount,
  unsentCount,
  sync,
  type Row,
} from "./sync";
import { readableNotes } from "./readable";
import { lockedRemote, CantOpen, type RawRemote } from "./privateSync";
import {
  alertKey,
  checkAsking,
  connectPrivate,
  continueSwitch,
  forgetPrivateState,
  leaveDevice,
  lookForRequests,
  planSync,
} from "./privateAccount";
import { fetchInTime, isTooSlow } from "./fetchInTime";
import { android, desktop } from "./platform";

const ENABLED_KEY = "neotes-sync";
const PENDING_KEY = "neotes-signing-in";
const LAST_KEY = "neotes-last-synced";
/** The name typed at sign-up, until the sign-in finishes and it is saved to the account. */
const NAME_KEY = "neotes-signing-in-name";
/** Why the last account stopped syncing, until someone signs in again. */
const ENDED_KEY = "neotes-account-ended";
const CHECK_ACCOUNT_MS = 60_000;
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
  otherAccount: { count: number; unsaved: number; maybeGone: boolean } | null;
  /** The account here was deactivated or removed, or the server signed it out. */
  ended: Ended | null;
};

export type Ended = {
  kind: "deactivated" | "removed" | "signedOut";
  email: string | null;
  /** The person closed the message about it. Settings still says so. */
  seen: boolean;
};

const savedEnded = (): Ended | null => {
  try {
    return JSON.parse(localStorage.getItem(ENDED_KEY) ?? "null");
  } catch {
    return null;
  }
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
  ended: savedEnded(),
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
if (supabase)
  connectPrivate({
    supabase,
    session: () => session,
    syncNow: () => syncNow(),
  });

/** The online copy as the server keeps it: neotes of a Private Account stay locked here. */
const raw: RawRemote = {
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
  async row(id) {
    const { data } = await supabase!
      .from("notes")
      .select("id, rev, data")
      .eq("id", id)
      .maybeSingle()
      .throwOnError();
    return data as Row | null;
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
    if (await accountEnded()) return;
    const userId = session.user.id;
    // A Private Account on a device without its key, or a new account that hasn't chosen yet,
    // sends nothing. The screens in PrivateAccount.tsx say what to do.
    const plan = await planSync(userId);
    if (!plan.sync) {
      set({ status: "idle", problem: null });
      return;
    }
    await sync(lockedRemote(raw, plan), userId);
    await continueSwitch(raw, plan);
    const lastSynced = Date.now();
    localStorage.setItem(LAST_KEY, String(lastSynced));
    set({ status: "synced", problem: null, lastSynced, otherAccount: null });
    // Reminders for phones. A problem here never makes the sync look failed.
    const { user, access_token } = session;
    void readableNotes()
      .then(async (notes) =>
        sendAlerts(notes, user.id, access_token, await alertKey(user.id)),
      )
      .catch((error) => console.error("Could not send alerts", error));
  } catch (error) {
    // The internet may be fine again already, and nothing else would say so.
    if (isTooSlow(error)) syncSoon(RETRY_MS);
    if (
      String((error as { message?: string })?.message).includes(
        "Account deactivated",
      )
    ) {
      await endAccount("deactivated");
    } else if (error instanceof CantOpen) {
      console.error("Could not open a neote", error);
      set({
        status: "error",
        problem:
          "A neote online can't be opened with this device's key, so nothing was changed. Your neotes here are safe.",
      });
    } else if (error instanceof OtherAccount) {
      const { count, unsaved, maybeGone } = error;
      set({
        status: "idle",
        otherAccount: session && { count, unsaved, maybeGone },
      });
    } else {
      // Notes are safe on this device, and the next sync picks up where this one stopped.
      console.error("Could not sync", error);
      set({
        status: isOffline(error) ? "offline" : "error",
        problem: storageProblem(error),
      });
    }
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    syncSoon();
  }
}

/** The two limits in supabase/limits.sql. The other neotes still sync. */
function storageProblem(error: unknown) {
  const message = String((error as { message?: string })?.message);
  if (message.includes("Neote too big"))
    return "A neote is too big to sync (over 2 MB). It's safe on this device. Split it into smaller neotes to sync it.";
  if (message.includes("Account storage full"))
    return "Your account's online space is full, so new changes stay on this device. Delete neotes you don't need and empty the Trash.";
  return null;
}

let lastAccountCheck = 0;
/** Set while Neotes signs out by itself or because the person asked, so it is not taken as the server doing it. */
let leaving = false;

/**
 * Asks the server whether this account is still active, at most once a minute. The sign-in on this
 * device stays valid for up to an hour after the admin deactivates or removes the account, so this
 * is how the person finds out. It also tells the admin page when the person was last active.
 */
async function accountEnded() {
  if (Date.now() - lastAccountCheck < CHECK_ACCOUNT_MS) return false;
  const { data, error } = await supabase!.rpc("account_status");
  if (error) return false; // Offline, or a server without this check yet.
  lastAccountCheck = Date.now();
  if (data === "deactivated" || data === "removed") {
    await endAccount(data);
    return true;
  }
  return false;
}

/** Signs out here and says why. The neotes stay on this device. */
async function endAccount(kind: Ended["kind"]) {
  // The online copy is gone, so the neotes here may be the only one: never call them "still online".
  if (kind !== "deactivated") await markAccountGone().catch(console.error);
  const ended: Ended = { kind, email: state.email, seen: false };
  localStorage.setItem(ENDED_KEY, JSON.stringify(ended));
  await leavePush(session?.access_token ?? null, false).catch(console.error);
  if (session) {
    leaving = true;
    await supabase!.auth.signOut({ scope: "local" }).catch(console.error);
    leaving = false;
  }
  set({ ended, status: "idle" });
}

/** The person read the message about their account. */
export function closeEndedMessage() {
  if (!state.ended) return;
  const ended = { ...state.ended, seen: true };
  localStorage.setItem(ENDED_KEY, JSON.stringify(ended));
  set({ ended });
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
  forgetPrivateState();
  if (next) setPendingEmail(null);
  lastAccountCheck = 0;
  if (next) localStorage.removeItem(ENDED_KEY);
  const name = next?.user.user_metadata?.name;
  set({
    email: next?.user.email ?? null,
    name: typeof name === "string" && name.trim() ? name.trim() : null,
    status: "idle",
    problem: null,
    otherAccount: null,
    ...(next ? { ended: null } : {}),
  });
  // Not inside this callback: Supabase waits for it to finish.
  setTimeout(async () => {
    await supabase!.removeAllChannels();
    if (!session) return;
    void saveTypedName();
    rejoinPush(session.access_token).catch(console.error);
    supabase!
      .channel("notes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notes" },
        () => syncSoon(300),
      )
      // A switch made on another device, or a new device asking to be approved.
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "account_locks" },
        () => syncSoon(300),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "device_requests" },
        () => {
          void checkAsking().catch(console.error);
          void lookForRequests().catch(console.error);
        },
      )
      .subscribe();
    syncSoon(0);
  });
}

/** Call once, when Neotes starts. */
export function startCloud() {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((event, next) => {
    // Signed out without anyone asking: the server refused the sign-in, as it does once an account
    // is deactivated or removed and the check above did not get to say so first.
    if (event === "SIGNED_OUT" && session && !leaving && !state.ended)
      setTimeout(() => void endAccount("signedOut"));
    changeSession(next);
  });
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
    void lookForRequests().catch(console.error);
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
  if (/banned/i.test(error.message) || error.code === "user_banned")
    return "This account is deactivated, so it can't sign in. Ask the admin of Neotes.";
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
  await leavePush(session?.access_token ?? null, true).catch(console.error);
  await endSession();
}

async function endSession() {
  // Only here. Other devices stay signed in.
  leaving = true;
  try {
    await supabase!.auth.signOut({ scope: "local" });
  } finally {
    leaving = false;
  }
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
 * them back. Returns how many are not online yet when it refuses, else 0. The laptop's daily
 * backups go first, so if that fails nothing else is gone yet.
 */
export async function signOutAndRemove(
  alsoDeviceOnly: boolean,
  alsoBackups: boolean,
) {
  const { unsent } = await signOutCheck();
  if (unsent) return unsent;
  if (alsoBackups) await deleteAutoBackups();
  // Before the neotes go: a slow answer after that would give a sync time to bring them back.
  await leavePush(session?.access_token ?? null, false).catch(console.error);
  try {
    await removeLocalCopy(alsoDeviceOnly);
  } catch (error) {
    if (error instanceof OtherAccount) return error.unsaved;
    throw error;
  }
  // A Private Account's key goes too: this device has to be approved again to open it.
  if (session) await leaveDevice(session.user.id).catch(console.error);
  clearTimeout(timer);
  await endSession();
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
  /** none, open, private, to_private or to_open. Missing before private-accounts.sql. */
  account?: string;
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

/** Alerts, phones and AI counts kept on the Cloudflare side. False when it could not be done. */
const forgetOnServer = async (person: string) => {
  for (let tries = 0; tries < 3; tries++) {
    try {
      await adminServer("forget", { user: person });
      return true;
    } catch (error) {
      console.error(error);
    }
  }
  return false;
};

/** False when the account changed, but its reminders could not be cleared. */
export async function adminSetActive(person: string, active: boolean) {
  const { error } = await supabase!.rpc("admin_set_active", { person, active });
  if (error) throw new Error(error.message);
  // Reminders stop too. Signing in again after a reactivation sends them again.
  return active || forgetOnServer(person);
}

export async function adminRemove(person: string) {
  const { error } = await supabase!.rpc("admin_remove", { person });
  if (error) throw new Error(error.message);
  return forgetOnServer(person);
}
