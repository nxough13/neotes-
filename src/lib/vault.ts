import { useSyncExternalStore } from "react";
import type { JSONContent } from "@tiptap/react";
import { brandNamed } from "./brands";
import { db } from "./db";

/**
 * Passwords are only ever saved scrambled (AES-GCM). The key for that is random, and is itself
 * saved scrambled with the PIN, so changing the PIN does not touch the passwords. It is never
 * written down readable, and is forgotten when the vault locks.
 */

export type Account = {
  id: string;
  name: string;
  username: string;
  password: string;
  website: string;
  notes: string;
};

export const MIN_PIN = 6;
const LOCK_AFTER_MS = 5 * 60_000;
/** Makes every guess at the PIN slow. The number OWASP recommends for PBKDF2 with SHA-256. */
const ROUNDS = 600_000;

let key: CryptoKey | null = null;
/**
 * Keys of synced Passwords neotes opened on this device, by their scrambled key. A synced neote
 * carries its own random key, scrambled with its PIN, so the same PIN opens it on every device.
 * When its PIN is changed anywhere, the scrambled key changes too and it locks here.
 */
const syncedKeys = new Map<string, CryptoKey>();
/** Bumped on every lock and unlock, for React. */
let version = 0;
let lastUsed = 0;
const listeners = new Set<() => void>();

function changed() {
  version++;
  lastUsed = Date.now();
  listeners.forEach((listener) => listener());
}

function setKey(next: CryptoKey | null) {
  key = next;
  changed();
}

/** Locks every Passwords neote, synced ones too. */
export const lockVault = () => {
  syncedKeys.clear();
  setKey(null);
};

/** Call whenever someone does something with their passwords. */
export function keepUnlocked() {
  lastUsed = Date.now();
}

function lockIfIdle() {
  if ((key || syncedKeys.size) && Date.now() - lastUsed >= LOCK_AFTER_MS)
    lockVault();
}

if (typeof window !== "undefined") {
  setInterval(lockIfIdle, 5000);
  // Timers stand still while the laptop sleeps.
  window.addEventListener("focus", lockIfIdle);
}

/** Whether this Passwords neote can be read now. */
export const isOpen = (content: JSONContent | null) => {
  const { lock } = vaultAttrs(content);
  return lock ? syncedKeys.has(lock.data) : key !== null;
};

export function useVaultOpen(content: JSONContent | null) {
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => version,
  );
  return isOpen(content);
}

const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
const decode = (text: string) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function keyFromPin(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  rounds: number,
) {
  const secret = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

type Sealed = { iv: string; data: string };

async function encrypt(
  key: CryptoKey,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { iv: encode(iv), data: encode(new Uint8Array(data)) };
}

/** Throws when the key is not the right one. */
const decrypt = async (key: CryptoKey, { iv, data }: Sealed) =>
  new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv) },
      key,
      decode(data),
    ),
  );

const importKey = (raw: Uint8Array<ArrayBuffer>) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

async function saveKey(raw: Uint8Array<ArrayBuffer>, pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const sealed = await encrypt(await keyFromPin(pin, salt, ROUNDS), raw);
  await db.vault.put({
    key: "vault",
    salt: encode(salt),
    rounds: ROUNDS,
    ...sealed,
  });
}

/** A synced neote's key, scrambled with its PIN. The PIN itself is never saved anywhere. */
type Lock = Sealed & { salt: string; rounds: number };

async function lockWith(
  raw: Uint8Array<ArrayBuffer>,
  pin: string,
): Promise<Lock> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const sealed = await encrypt(await keyFromPin(pin, salt, ROUNDS), raw);
  return { salt: encode(salt), rounds: ROUNDS, ...sealed };
}

async function openLock(lock: Lock, pin: string) {
  try {
    return await decrypt(
      await keyFromPin(pin, decode(lock.salt), lock.rounds),
      lock,
    );
  } catch {
    return null;
  }
}

/** The PIN for synced passwords: a copy online can be guessed at forever, so it has to be longer. */
export const MIN_SYNCED_PIN = 8;

export function syncedPinProblem(pin: string, again: string): string | null {
  if (
    pin.length < MIN_SYNCED_PIN ||
    !/\p{L}/u.test(pin) ||
    !/\p{N}/u.test(pin)
  ) {
    return `Use ${MIN_SYNCED_PIN} or more characters, with both letters and numbers.`;
  }
  return pin === again ? null : "The two PINs are not the same.";
}

/**
 * Turns accounts into a synced Passwords neote, with a new key that only `pin` opens, and leaves
 * it open. Nothing readable is kept outside the scrambled part, not even which accounts it has.
 */
export async function makeSynced(
  accounts: Account[],
  pin: string,
): Promise<JSONContent> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const lock = await lockWith(raw, pin);
  const noteKey = await importKey(raw);
  syncedKeys.set(lock.data, noteKey);
  changed();
  return sealedDoc(noteKey, lock, accounts);
}

async function sealedDoc(noteKey: CryptoKey, lock: Lock, accounts: Account[]) {
  const sealed = await encrypt(
    noteKey,
    new TextEncoder().encode(JSON.stringify(accounts)),
  );
  return vaultDoc({ brands: [], count: 0, synced: true, lock, sealed });
}

/** False when the PIN is wrong. */
export async function unlockSynced(
  content: JSONContent | null,
  pin: string,
): Promise<boolean> {
  const { lock } = vaultAttrs(content);
  const raw = lock && (await openLock(lock, pin));
  if (!lock || !raw) return false;
  syncedKeys.set(lock.data, await importKey(raw));
  changed();
  return true;
}

/** The same neote with a new PIN, or null when `from` is wrong. Other devices then need the new one. */
export async function changeSyncedPin(
  content: JSONContent | null,
  from: string,
  to: string,
) {
  const attrs = vaultAttrs(content);
  const raw = attrs.lock && (await openLock(attrs.lock, from));
  if (!raw) return null;
  const lock = await lockWith(raw, to);
  syncedKeys.set(lock.data, await importKey(raw));
  changed();
  return vaultDoc({ ...attrs, lock });
}

/** Null when the PIN is wrong. */
async function openKey(pin: string) {
  const vault = await db.vault.get("vault");
  if (!vault) return null;
  try {
    return await decrypt(
      await keyFromPin(pin, decode(vault.salt), vault.rounds),
      vault,
    );
  } catch {
    return null;
  }
}

/** The first PIN on this device. Never replaces one, because that would lose the passwords. */
export async function createPin(pin: string) {
  if (await db.vault.get("vault")) throw new Error("There is a PIN already");
  const raw = crypto.getRandomValues(new Uint8Array(32));
  await saveKey(raw, pin);
  setKey(await importKey(raw));
}

export async function unlockVault(pin: string): Promise<boolean> {
  const raw = await openKey(pin);
  if (raw) setKey(await importKey(raw));
  return raw !== null;
}

export async function changePin(from: string, to: string): Promise<boolean> {
  const raw = await openKey(from);
  if (raw) await saveKey(raw, to);
  return raw !== null;
}

/**
 * For a forgotten PIN: throws away the PIN and every password it opens. Synced Passwords neotes
 * have their own PIN and key, so they stay as they are.
 */
export async function eraseVault() {
  await db.transaction("rw", db.vault, db.notes, db.noteVersions, async () => {
    const notes = await db.notes.where("type").equals("password").toArray();
    for (const note of notes) {
      if (vaultAttrs(note.content).lock) {
        // Older copies from before it was synced can never be opened again.
        await db.noteVersions
          .where("noteId")
          .equals(note.id)
          .filter((version) => !vaultAttrs(version.content).lock)
          .delete();
        continue;
      }
      await db.notes.put({
        ...note,
        content: startVault([]),
        updatedAt: Date.now(),
      });
      await db.noteVersions.where("noteId").equals(note.id).delete();
    }
    await db.vault.clear();
  });
  lockVault();
}

/**
 * What a Passwords neote keeps as its content. Readable without the PIN: which known logos it has
 * and how many accounts, for its tile. `names` are accounts picked before there was anything secret.
 */
export type VaultAttrs = {
  brands: string[];
  count: number;
  names?: string[];
  sealed?: Sealed;
  /** Synced + PIN: the neote's own key, scrambled with its PIN. */
  synced?: boolean;
  lock?: Lock;
};

const vaultDoc = (attrs: VaultAttrs): JSONContent => ({
  type: "doc",
  content: [{ type: "vault", attrs }],
});

const brandsOf = (names: string[]) => [
  ...new Set(names.flatMap((name) => brandNamed(name)?.id ?? [])),
];

export const startVault = (names: string[]) =>
  vaultDoc({ brands: brandsOf(names), count: names.length, names });

export const vaultAttrs = (content: JSONContent | null) =>
  (content?.content?.[0]?.attrs ?? { brands: [], count: 0 }) as VaultAttrs;

export const newAccount = (name: string): Account => ({
  id: crypto.randomUUID(),
  name,
  username: "",
  password: "",
  website: brandNamed(name)?.website ?? "",
  notes: "",
});

/** Scrambles accounts the way `content` is kept: synced, or on this device. Throws when it is locked. */
export async function seal(
  accounts: Account[],
  content: JSONContent | null = null,
): Promise<JSONContent> {
  const { lock } = vaultAttrs(content);
  if (lock) {
    const noteKey = syncedKeys.get(lock.data);
    if (!noteKey) throw new Error("The vault is locked");
    return sealedDoc(noteKey, lock, accounts);
  }
  if (!key) throw new Error("The vault is locked");
  const sealed = await encrypt(
    key,
    new TextEncoder().encode(JSON.stringify(accounts)),
  );
  const names = accounts.map((account) => account.name);
  return vaultDoc({ brands: brandsOf(names), count: accounts.length, sealed });
}

/** Throws when it was scrambled with a key that is gone. */
export async function unseal(content: JSONContent | null): Promise<Account[]> {
  const { names, sealed, lock } = vaultAttrs(content);
  if (!sealed) return (names ?? []).map(newAccount);
  const opener = lock ? syncedKeys.get(lock.data) : key;
  if (!opener) throw new Error("The vault is locked");
  return JSON.parse(
    new TextDecoder().decode(await decrypt(opener, sealed)),
  ) as Account[];
}

/** No letters or numbers that look alike, for when it has to be typed over. */
const LETTERS =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#$%&*+-=?@";

export function makePassword(length = 18): string {
  let made = "";
  while (made.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      // Skipping the rest keeps every character equally likely.
      if (byte < 256 - (256 % LETTERS.length) && made.length < length)
        made += LETTERS[byte % LETTERS.length];
    }
  }
  return made;
}

/**
 * How many accounts a synced neote has is part of what is scrambled, so it is only known on a
 * device that has opened it. Kept here on this device, and only for the version that was opened.
 */
const COUNTS_KEY = "neotes-synced-counts";

function syncedCounts(): Record<string, { data: string; count: number }> {
  try {
    return JSON.parse(localStorage.getItem(COUNTS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function rememberCount(
  noteId: string,
  content: JSONContent | null,
  count: number,
) {
  const { sealed, lock } = vaultAttrs(content);
  if (!lock || !sealed) return;
  localStorage.setItem(
    COUNTS_KEY,
    JSON.stringify({
      ...syncedCounts(),
      [noteId]: { data: sealed.data, count },
    }),
  );
}

/** "3 accounts", or "Locked" for a synced neote not yet opened in this version on this device. */
export function accountsText(
  noteId: string,
  content: JSONContent | null,
): string {
  const { lock, sealed, count } = vaultAttrs(content);
  const known = lock ? syncedCounts()[noteId] : undefined;
  const shown = lock
    ? sealed && known?.data === sealed.data
      ? known.count
      : null
    : count;
  return shown === null
    ? "Locked"
    : `${shown} account${shown === 1 ? "" : "s"}`;
}

/**
 * Scrambles a sample word exactly the way saved passwords are scrambled (a key made from a PIN
 * with PBKDF2, then AES-GCM), so the example shown to people is the real thing. The sample PIN
 * is made up on the spot and thrown away; no saved password or real PIN is used.
 */
export async function scrambleExample(word: string): Promise<string> {
  const pin = encode(crypto.getRandomValues(new Uint8Array(6)));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { iv, data } = await encrypt(
    await keyFromPin(pin, salt, ROUNDS),
    new TextEncoder().encode(word),
  );
  return iv + data;
}
