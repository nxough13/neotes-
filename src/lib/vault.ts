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
let lastUsed = 0;
const listeners = new Set<() => void>();

function setKey(next: CryptoKey | null) {
  key = next;
  lastUsed = Date.now();
  listeners.forEach((listener) => listener());
}

export const lockVault = () => setKey(null);

/** Call whenever someone does something with their passwords. */
export function keepUnlocked() {
  lastUsed = Date.now();
}

function lockIfIdle() {
  if (key && Date.now() - lastUsed >= LOCK_AFTER_MS) lockVault();
}

if (typeof window !== "undefined") {
  setInterval(lockIfIdle, 5000);
  // Timers stand still while the laptop sleeps.
  window.addEventListener("focus", lockIfIdle);
}

export const useVaultOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => key !== null,
  );

const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
const decode = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

async function keyFromPin(pin: string, salt: Uint8Array<ArrayBuffer>, rounds: number) {
  const secret = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

type Sealed = { iv: string; data: string };

async function encrypt(key: CryptoKey, bytes: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  return { iv: encode(iv), data: encode(new Uint8Array(data)) };
}

/** Throws when the key is not the right one. */
const decrypt = async (key: CryptoKey, { iv, data }: Sealed) =>
  new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, key, decode(data)));

const importKey = (raw: Uint8Array<ArrayBuffer>) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

async function saveKey(raw: Uint8Array<ArrayBuffer>, pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const sealed = await encrypt(await keyFromPin(pin, salt, ROUNDS), raw);
  await db.vault.put({ key: "vault", salt: encode(salt), rounds: ROUNDS, ...sealed });
}

/** Null when the PIN is wrong. */
async function openKey(pin: string) {
  const vault = await db.vault.get("vault");
  if (!vault) return null;
  try {
    return await decrypt(await keyFromPin(pin, decode(vault.salt), vault.rounds), vault);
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

/** For a forgotten PIN: throws away every saved password, and the PIN. */
export async function eraseVault() {
  await db.transaction("rw", db.vault, db.notes, db.noteVersions, async () => {
    const notes = await db.notes.where("type").equals("password").toArray();
    for (const note of notes) {
      await db.notes.put({ ...note, content: startVault([]), updatedAt: Date.now() });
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
export type VaultAttrs = { brands: string[]; count: number; names?: string[]; sealed?: Sealed };

const vaultDoc = (attrs: VaultAttrs): JSONContent => ({ type: "doc", content: [{ type: "vault", attrs }] });

const brandsOf = (names: string[]) => [...new Set(names.flatMap((name) => brandNamed(name)?.id ?? []))];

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

/** Throws when the vault is locked. */
export async function seal(accounts: Account[]): Promise<JSONContent> {
  if (!key) throw new Error("The vault is locked");
  const sealed = await encrypt(key, new TextEncoder().encode(JSON.stringify(accounts)));
  const names = accounts.map((account) => account.name);
  return vaultDoc({ brands: brandsOf(names), count: accounts.length, sealed });
}

/** Throws when it was scrambled with a key that is gone. */
export async function unseal(content: JSONContent | null): Promise<Account[]> {
  const { names, sealed } = vaultAttrs(content);
  if (!sealed) return (names ?? []).map(newAccount);
  if (!key) throw new Error("The vault is locked");
  return JSON.parse(new TextDecoder().decode(await decrypt(key, sealed))) as Account[];
}

/** No letters or numbers that look alike, for when it has to be typed over. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!#$%&*+-=?@";

export function makePassword(length = 18): string {
  let made = "";
  while (made.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      // Skipping the rest keeps every character equally likely.
      if (byte < 256 - (256 % LETTERS.length) && made.length < length) made += LETTERS[byte % LETTERS.length];
    }
  }
  return made;
}
