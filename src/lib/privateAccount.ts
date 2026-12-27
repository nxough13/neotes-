import { useSyncExternalStore } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { db } from "./db";
import { exportNote } from "./exportNote";
import {
  approvalDigits,
  commitment,
  dropKey,
  heldKey,
  holdKey,
  newAccountKey,
  newKeyId,
  newRecoveryCode,
  newSide,
  readRecoveryCode,
  sealKind,
  unwrapForDevice,
  unwrapWithCode,
  wrapForDevice,
  wrapWithCode,
  type HeldKey,
  type Side,
} from "./lock";
import { android, desktop } from "./platform";
import {
  convertAll,
  planFor,
  type Kind,
  type LockRow,
  type Plan,
  type RawRemote,
} from "./privateSync";

/**
 * Private and Open Accounts, as the screens see them: the account type, what this device has to do
 * before it syncs, approving new devices, and switching. The locking itself is in lock.ts, and
 * how it meets sync in privateSync.ts.
 */

export type ApprovedDevice = { id: string; label: string; approved_at: string };

/** On a new device, asking an approved one for the key. */
export type Asking = {
  id: string;
  /** Shown once an approved device answered. */
  digits: string | null;
  /** The kind of device that answered, where the person types the number. */
  where: string | null;
  status: "waiting" | "showing" | "approved" | "cancelled" | "expired";
};

/** On an approved device, a new device asking. */
export type Asked = {
  id: string;
  label: string;
  at: number;
  status: "asking" | "typing" | "approved" | "cancelled";
  triesLeft: number;
  /** The new device showed its key, so the number can be checked. */
  ready: boolean;
};

export type PrivateState = {
  /** Null until known, and on a server without private accounts yet. */
  kind: Kind | null;
  need: Extract<Plan, { sync: false }>["need"] | null;
  /** This device holds the account's current key. */
  held: boolean;
  /** An account that already synced never chose: ask once. */
  offerChoice: boolean;
  progress: { done: number; total: number } | null;
  devices: ApprovedDevice[];
  asking: Asking | null;
  asked: Asked | null;
};

let state: PrivateState = {
  kind: null,
  need: null,
  held: false,
  offerChoice: false,
  progress: null,
  devices: [],
  asking: null,
  asked: null,
};
const listeners = new Set<() => void>();
function set(changes: Partial<PrivateState>) {
  state = { ...state, ...changes };
  listeners.forEach((listener) => listener());
}
export const privateState = () => state;

export function usePrivate() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

type Hooks = {
  supabase: SupabaseClient;
  session: () => Session | null;
  syncNow: () => Promise<void>;
};
let hooks: Hooks | null = null;
/** Called by cloud.ts, which owns the connection. */
export const connectPrivate = (given: Hooks) => {
  hooks = given;
  // Live updates may not reach every network, so an approved device in front also looks every
  // few seconds for a new device asking. It is one small read.
  setInterval(() => {
    if (document.visibilityState === "visible" && state.held)
      void lookForRequests().catch(console.error);
  }, 5000);
};
const client = () => hooks!.supabase;
const me = () => hooks!.session()?.user.id ?? null;

async function rpc<T>(name: string, args: object = {}) {
  const { data, error } = await client().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// This device

const DEVICE_KEY = "neotes-device-id";
export function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** The kind of device, the only thing the server keeps about it. */
export function deviceLabel() {
  if (desktop) return "Windows laptop";
  if (android) return "Android phone";
  const agent = navigator.userAgent;
  const where = /Android/i.test(agent)
    ? "Android phone"
    : /iPhone|iPad/i.test(agent)
      ? "iPhone"
      : /Windows/i.test(agent)
        ? "Windows"
        : /Mac/i.test(agent)
          ? "Mac"
          : "computer";
  return `Web app on ${where === "computer" ? "a computer" : where}`;
}

// What to do before syncing

const ASKED_KEY = "neotes-account-type-asked";
const askedAlready = (userId: string) =>
  (localStorage.getItem(ASKED_KEY) ?? "").split(" ").includes(userId);

/** Null when the server has no private accounts yet (private-accounts.sql not run). */
async function readLock(): Promise<LockRow | null | undefined> {
  const { data, error } = await client()
    .from("account_locks")
    .select("kind, key_id, wrapped_key, sealed_kind")
    .maybeSingle();
  if (error) {
    // The table isn't there: everything works as before.
    if (error.code === "42P01" || error.code === "PGRST205") return undefined;
    throw new Error(error.message);
  }
  return data as LockRow | null;
}

let currentPlan: Plan | null = null;

/** Decides, before each sync, whether and how this device syncs. Throws when offline. */
export async function planSync(userId: string): Promise<Plan> {
  const lock = await readLock();
  if (lock === undefined) {
    set({ kind: null, need: null, held: false, offerChoice: false });
    return (currentPlan = {
      sync: true,
      held: null,
      encrypt: false,
      switching: null,
    });
  }
  let held = await heldKey(userId);
  const plan = await planFor(lock, held, async () => {
    const { data, error } = await client().from("notes").select("id").limit(1);
    if (error) throw new Error(error.message);
    return data.length > 0;
  });
  if (plan.sync && plan.forgetKey) {
    await dropKey(userId);
    held = null;
  }
  set({
    kind: lock?.kind ?? "none",
    need: plan.sync ? null : plan.need,
    held: Boolean(plan.sync && plan.held && !plan.forgetKey),
    offerChoice: Boolean(
      plan.sync && plan.offerChoice && !askedAlready(userId),
    ),
    ...(plan.sync && plan.switching ? {} : { progress: null }),
  });
  if (state.kind === "private" || state.kind === "to_private")
    void loadDevices();
  if (state.held) void lookForRequests();
  if (state.asking && plan.sync) set({ asking: null });
  return (currentPlan = plan);
}

/** After a sync: carries on with a switch until nothing is left in the old form. */
export async function continueSwitch(raw: RawRemote, plan: Plan) {
  if (!plan.sync || !plan.switching || !plan.held) return;
  const held = plan.held;
  await convertAll(raw, held, plan.switching, (done, total) =>
    set({ progress: { done, total } }),
  );
  const to = plan.switching === "to_private" ? "private" : "open";
  const kind = await rpc<string>("finish_switch", {
    sealed: await sealKind(held, to),
  });
  if (kind === "open") {
    await dropKey(held.userId);
    set({ held: false, devices: [] });
  }
  set({ kind: kind as Kind, progress: null });
}

/** Locked reminders, for a Private Account. */
export const alertKey = async (userId: string) =>
  currentPlan?.sync && currentPlan.encrypt ? await heldKey(userId) : null;

// Choosing

export function decideLater() {
  const userId = me();
  if (!userId) return;
  localStorage.setItem(
    ASKED_KEY,
    `${localStorage.getItem(ASKED_KEY) ?? ""} ${userId}`.trim(),
  );
  set({ offerChoice: false });
}

export async function chooseOpen() {
  await rpc("choose_open");
  decideLater();
  await hooks!.syncNow();
}

/** Whether an email code was typed in the last few minutes, as the server checks it. */
export function codeIsFresh() {
  const token = hooks?.session()?.access_token;
  if (!token) return false;
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    const latest = Math.max(
      0,
      ...(payload.amr ?? []).map(
        (one: { timestamp?: number }) => one.timestamp ?? 0,
      ),
    );
    // A little less than the server's 10 minutes, so it doesn't run out halfway.
    return latest > Date.now() / 1000 - 8 * 60;
  } catch {
    return false;
  }
}

export async function sendCheckCode() {
  const email = hooks!.session()?.user.email;
  if (!email) throw new Error("Not signed in");
  const { error } = await client().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  });
  if (error) throw new Error(error.message);
  return email;
}

export async function checkCode(code: string) {
  const email = hooks!.session()?.user.email;
  const { error } = await client().auth.verifyOtp({
    email: email!,
    token: code.trim(),
    type: "email",
  });
  if (error)
    throw new Error(
      error.code === "otp_expired"
        ? "That code is wrong or too old. Send a new one."
        : error.message,
    );
}

// The recovery code

let pending: { held: HeldKey; secret: Uint8Array; code: string } | null = null;

/** A new key and code for a Private Account, or a new code for the key this device holds. */
export async function makeRecoveryCode(forKey: "new" | "held") {
  const userId = me()!;
  const held =
    forKey === "held"
      ? await heldKey(userId)
      : { userId, keyId: newKeyId(), key: newAccountKey() };
  if (!held) throw new Error("This device has no key");
  const { code, secret } = await newRecoveryCode();
  pending = { held, secret, code };
  return code;
}

export const codeMatches = (typed: string) =>
  Boolean(pending) &&
  typed.replace(/\s/g, "").toUpperCase() ===
    pending!.code.replace(/\s/g, "").slice(-4);

export async function saveCodeFile(code: string) {
  const paragraph = (text: string) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  });
  return exportNote(
    {
      title: "Neotes recovery code",
      content: {
        type: "doc",
        content: [
          paragraph(code),
          paragraph(
            "This code opens your Private Account if you lose your devices. Keep it somewhere outside Neotes. Anyone who has it and can open your email can read your neotes.",
          ),
        ],
      },
    },
    "txt",
  );
}

/** Starts locking everything. The neotes are encrypted and uploaded again by the next syncs. */
export async function turnOnPrivate() {
  if (!pending) throw new Error("Make a recovery code first");
  const { held, secret } = pending;
  await rpc("start_private", {
    new_key_id: held.keyId,
    wrapped: await wrapWithCode(held, secret),
    sealed: await sealKind(held, "to_private"),
  });
  await holdKey(held);
  pending = null;
  await rpc("add_device", {
    device: deviceId(),
    device_label: deviceLabel(),
  }).catch(console.error);
  decideLater();
  set({
    held: true,
    kind: "to_private",
    need: null,
    progress: { done: 0, total: 0 },
  });
  await hooks!.syncNow();
}

export async function saveNewRecoveryCode() {
  if (!pending) throw new Error("Make a recovery code first");
  const { held, secret } = pending;
  await rpc("set_recovery", {
    for_key: held.keyId,
    wrapped: await wrapWithCode(held, secret),
  });
  pending = null;
}

export async function switchToOpen() {
  const held = await heldKey(me()!);
  if (!held) throw new Error("This device has no key");
  await rpc("start_open", { sealed: await sealKind(held, "to_open") });
  set({ kind: "to_open", progress: { done: 0, total: 0 } });
  await hooks!.syncNow();
}

/** Opens a Private Account here with its recovery code. Returns a problem to show, or null. */
export async function openWithCode(typed: string) {
  const secret = await readRecoveryCode(typed);
  if (!secret)
    return "That isn't a whole recovery code. Check each group of 4.";
  const lock = await readLock();
  if (!lock?.wrapped_key || !lock.key_id)
    return "This account has no recovery code.";
  const held = await unwrapWithCode(
    lock.wrapped_key,
    secret,
    me()!,
    lock.key_id,
  );
  if (!held)
    return "That recovery code doesn't open this account. It may be an old one that was replaced.";
  await holdKey(held);
  await rpc("add_device", {
    device: deviceId(),
    device_label: deviceLabel(),
  }).catch(console.error);
  set({ need: null, held: true });
  await hooks!.syncNow();
  return null;
}

/**
 * Deletes the locked online neotes for good, and chooses the account type again. The neotes on
 * this device stay, and go online again in the type chosen next.
 */
export async function startFresh() {
  await rpc("start_fresh");
  const userId = me()!;
  await dropKey(userId);
  await db.transaction("rw", db.synced, db.syncState, async () => {
    await db.synced.clear();
    await db.syncState.put({ key: "state", userId, cursor: 0 });
  });
  set({ held: false, need: null, asking: null });
  await hooks!.syncNow();
}

/** This device held a key the account no longer uses. Its neotes stay here. */
export async function forgetOldKey() {
  const userId = me();
  if (!userId) return;
  await dropKey(userId);
  set({ need: null });
  await hooks!.syncNow();
}

/** Signing out with "Remove": the key goes too. */
export async function leaveDevice(userId: string) {
  await rpc("forget_device", { device: deviceId() }).catch(console.error);
  await dropKey(userId);
  set({ held: false, devices: [], asking: null, asked: null });
}

async function loadDevices() {
  const { data } = await client()
    .from("devices")
    .select("id, label, approved_at")
    .order("approved_at");
  if (data) set({ devices: data as ApprovedDevice[] });
}

// Approving a new device: on the new device

const TEN_MINUTES = 10 * 60_000;
let mySide: Side | null = null;
let askTimer: ReturnType<typeof setInterval> | undefined;

/** Asks the approved devices for the key, with only a hash of this device's own key. */
export async function askForApproval() {
  const side = await newSide();
  const id = await rpc<string>("request_device", {
    device: deviceId(),
    device_label: deviceLabel(),
    commit_hash: await commitment(side.publicKey, side.nonce),
  });
  mySide = side;
  set({ asking: { id, digits: null, where: null, status: "waiting" } });
  clearInterval(askTimer);
  const started = Date.now();
  askTimer = setInterval(() => {
    if (Date.now() - started > TEN_MINUTES) {
      clearInterval(askTimer);
      if (state.asking?.status !== "approved")
        set({ asking: state.asking && { ...state.asking, status: "expired" } });
      return;
    }
    void checkAsking().catch(console.error);
  }, 2000);
}

/** Looks at this device's request, after a change was heard or every 2 seconds. */
export async function checkAsking() {
  const asking = state.asking;
  if (!asking || !mySide || asking.status === "approved") return;
  const { data: row } = await client()
    .from("device_requests")
    .select("*")
    .eq("id", asking.id)
    .maybeSingle();
  if (!row) return;
  if (row.status === "cancelled") {
    clearInterval(askTimer);
    set({ asking: { ...asking, status: "cancelled" } });
    return;
  }
  if (row.old_key && !row.new_key) {
    if (
      !(await rpc<boolean>("reveal_request", {
        request: asking.id,
        public_key: mySide.publicKey,
        nonce: mySide.nonce,
      }))
    )
      return;
  }
  if (row.old_key && !asking.digits) {
    set({
      asking: {
        ...asking,
        status: "showing",
        where: row.old_label,
        digits: await approvalDigits(
          mySide.publicKey,
          mySide.nonce,
          row.old_key,
          row.old_nonce,
        ),
      },
    });
  }
  if (row.status === "approved" && row.wrapped_key) {
    clearInterval(askTimer);
    const held = await unwrapForDevice(
      row.wrapped_key,
      mySide,
      row.old_key,
      asking.id,
      me()!,
      row.key_id,
    );
    await holdKey(held);
    mySide = null;
    set({
      asking: { ...state.asking!, status: "approved" },
      need: null,
      held: true,
    });
    await hooks!.syncNow();
  }
}

export async function stopAsking() {
  clearInterval(askTimer);
  const asking = state.asking;
  set({ asking: null });
  mySide = null;
  if (asking && asking.status !== "approved")
    await rpc("cancel_request", { request: asking.id }).catch(console.error);
}

// Approving a new device: on an approved device

let theirSide: Side | null = null;
let theirRequest: {
  commitment: string;
  newKey: string | null;
  newNonce: string | null;
} | null = null;

/** Answers a new request at once, so its number is ready when the person looks at it. */
export async function lookForRequests() {
  if (!hooks?.session() || !state.held) return;
  const { data: rows } = await client()
    .from("device_requests")
    .select("*")
    .eq("status", "open")
    .gt("created_at", new Date(Date.now() - TEN_MINUTES).toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  const row = rows?.[0];
  const asked = state.asked;
  if (asked && asked.status !== "approved" && (!row || row.id !== asked.id)) {
    // Cancelled on the new device, timed out, or replaced by a newer request.
    if (asked.status !== "cancelled")
      set({ asked: { ...asked, status: "cancelled" } });
    theirSide = null;
  }
  if (!row || row.device_id === deviceId()) return;
  if (!row.answered_by) {
    const side = await newSide();
    const answered = await rpc<boolean>("answer_request", {
      request: row.id,
      public_key: side.publicKey,
      nonce: side.nonce,
      device: deviceId(),
      device_label: deviceLabel(),
    });
    if (!answered) return;
    theirSide = side;
    theirRequest = { commitment: row.commitment, newKey: null, newNonce: null };
    set({
      asked: {
        id: row.id,
        label: row.label,
        at: Date.parse(row.created_at),
        status: "asking",
        triesLeft: 3 - row.wrong_tries,
        ready: false,
      },
    });
  } else if (
    row.answered_by === deviceId() &&
    theirSide &&
    state.asked?.id === row.id
  ) {
    if (row.new_key && theirRequest) {
      theirRequest = {
        ...theirRequest,
        newKey: row.new_key,
        newNonce: row.new_nonce,
      };
      const current = state.asked;
      if (current && !current.ready)
        set({ asked: { ...current, ready: true } });
    }
  }
}

export const startTyping = () =>
  state.asked && set({ asked: { ...state.asked, status: "typing" } });

/** The person typed the new device's number. Returns a problem to show, or null when approved. */
export async function approveWith(typed: string) {
  const asked = state.asked;
  if (!asked || !theirSide || !theirRequest?.newKey || !theirRequest.newNonce)
    return "The new device isn't ready yet. Wait a moment.";
  const held = await heldKey(me()!);
  if (!held) return "This device has no key.";
  const { newKey, newNonce } = theirRequest;
  // The new device must have kept to the key it promised before it saw this one.
  const kept = (await commitment(newKey, newNonce)) === theirRequest.commitment;
  const digits = await approvalDigits(
    newKey,
    newNonce,
    theirSide.publicKey,
    theirSide.nonce,
  );
  if (kept && typed.replace(/\D/g, "") === digits) {
    const approved = await rpc<boolean>("approve_request", {
      request: asked.id,
      for_key: held.keyId,
      wrapped: await wrapForDevice(held, theirSide, newKey, asked.id),
    });
    if (!approved) return "This request ended. Ask again on the new device.";
    theirSide = null;
    set({ asked: { ...asked, status: "approved" } });
    void loadDevices();
    return null;
  }
  const left = await rpc<number>("wrong_number", { request: asked.id });
  if (left <= 0) {
    theirSide = null;
    set({ asked: { ...asked, status: "cancelled", triesLeft: 0 } });
    return null;
  }
  set({ asked: { ...asked, triesLeft: left } });
  return `That number doesn't match. ${left} ${left === 1 ? "try" : "tries"} left.`;
}

/** "This isn't me". */
export async function refuseRequest() {
  const asked = state.asked;
  if (!asked) return;
  theirSide = null;
  set({ asked: { ...asked, status: "cancelled" } });
  await rpc("cancel_request", { request: asked.id }).catch(console.error);
}

export const closeAsked = () => set({ asked: null });

/** Signed out, or another person signed in. */
export function forgetPrivateState() {
  clearInterval(askTimer);
  mySide = theirSide = null;
  theirRequest = null;
  pending = null;
  currentPlan = null;
  set({
    kind: null,
    need: null,
    held: false,
    offerChoice: false,
    progress: null,
    devices: [],
    asking: null,
    asked: null,
  });
}
