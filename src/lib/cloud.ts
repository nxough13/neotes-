import { useSyncExternalStore } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createClient, type Session } from "@supabase/supabase-js";
import { liveQuery } from "dexie";
import { SUPABASE_KEY, SUPABASE_URL } from "./cloudConfig";
import { db, type Note } from "./db";
import { sync, type Remote, type Row } from "./sync";

const ENABLED_KEY = "neotes-sync";
const PAUSE_MS = 2000;
const CHECK_EVERY_MS = 5 * 60_000;
const PAGE = 200;

export type Cloud = {
  /** False until a Supabase project is filled in, in cloudConfig.ts. */
  available: boolean;
  email: string | null;
  enabled: boolean;
  status: "idle" | "syncing" | "synced" | "offline" | "error";
  /** Something to tell the person, such as why signing in failed. */
  problem: string | null;
};

let state: Cloud = {
  available: Boolean(SUPABASE_URL && SUPABASE_KEY),
  email: null,
  enabled: localStorage.getItem(ENABLED_KEY) !== "off",
  status: "idle",
  problem: null,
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
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: "pkce" } })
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
  !navigator.onLine || String(error).includes("Failed to fetch");

let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
let again = false;

function syncSoon(delay = PAUSE_MS) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

async function syncNow() {
  if (!session || !state.enabled) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  set({ status: "syncing" });
  try {
    await sync(remote, session.user.id);
    set({ status: "synced", problem: null });
  } catch (error) {
    // Notes are safe on this device, and the next sync picks up where this one stopped.
    console.error("Could not sync", error);
    set({ status: isOffline(error) ? "offline" : "error" });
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
  set({ email: next?.user.email ?? null, status: "idle", problem: null });
  // Not inside this callback: Supabase waits for it to finish.
  setTimeout(async () => {
    await supabase!.removeAllChannels();
    if (!session) return;
    supabase!
      .channel("notes")
      .on("postgres_changes", { event: "*", schema: "public", table: "notes" }, () => syncSoon(300))
      .subscribe();
    syncSoon(0);
  });
}

/** Call once, when Neotes starts. */
export function startCloud() {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((_event, next) => changeSession(next));
  if (isTauri()) {
    listen<string>("sign-in", (event) => void finishSignIn(event.payload)).catch(console.error);
  }
  liveQuery(() => db.notes.toArray()).subscribe({
    next: () => syncSoon(),
    error: console.error,
  });
  window.addEventListener("online", () => syncSoon(0));
  window.addEventListener("focus", () => syncSoon(0));
  setInterval(() => syncSoon(0), CHECK_EVERY_MS);
}

/** Emails a link that signs this device in. Returns what went wrong, or null. */
export async function sendSignInLink(email: string): Promise<string | null> {
  try {
    // The link opens in the browser, which hands the sign-in over to this address.
    const emailRedirectTo = isTauri()
      ? await invoke<string>("sign_in_wait")
      : window.location.origin;
    const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo } });
    if (!error) return null;
    if (isOffline(error)) return "Could not reach the internet. Check your connection.";
    if (error.status === 429) return "Too many emails for now. Try again in an hour.";
    return error.message;
  } catch (error) {
    return String(error);
  }
}

/** `query` is what came after the "?" in the address the link led to. */
async function finishSignIn(query: string) {
  const params = new URLSearchParams(query);
  const code = params.get("code");
  if (!code) {
    set({ problem: params.get("error_description") ?? "That link did not work." });
    return;
  }
  const { error } = await supabase!.auth.exchangeCodeForSession(code);
  set({ problem: error ? error.message : null });
}

export async function signOut() {
  // Only here. Other devices stay signed in.
  await supabase!.auth.signOut({ scope: "local" });
}

export function setSyncEnabled(enabled: boolean) {
  localStorage.setItem(ENABLED_KEY, enabled ? "on" : "off");
  set({ enabled, status: "idle" });
  if (enabled) syncSoon(0);
}
