import type { Note } from "./db";

/**
 * The lock of a Private Account: everything synced is encrypted on the device before it leaves.
 *
 * One random 32-byte account key opens everything. Separate keys for neotes, reminders, reminder
 * ids and the account type record are derived from it, so one can never be used as another. The
 * account key is kept on each approved device, and online only wrapped by the recovery code. The
 * developer, who runs the server, never sees it.
 */

export type Sealed = { iv: string; data: string };
/** What a Private Account saves online in place of a neote. */
export type Envelope = { enc: 1; keyId: string; iv: string; data: string };
/** What a device holds for one account. */
export type HeldKey = { userId: string; keyId: string; key: Uint8Array };

const text = new TextEncoder();

export const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
export const decode = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const bytesOf = (value: string) => text.encode(value);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(
    parts.reduce((size, part) => size + part.length, 0),
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));

export const newKeyId = () =>
  Array.from(random(8), (byte) => byte.toString(16).padStart(2, "0")).join("");

export const newAccountKey = () => random(32);

type Use = "notes" | "alerts" | "alert ids" | "account type";

/** One of the keys derived from the account key. */
async function derived(raw: Uint8Array, use: Use) {
  const base = await crypto.subtle.importKey(
    "raw",
    raw as BufferSource,
    "HKDF",
    false,
    ["deriveKey"],
  );
  const params = {
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(0),
    info: bytesOf(`neotes ${use}`),
  };
  return use === "alert ids"
    ? crypto.subtle.deriveKey(
        params,
        base,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign"],
      )
    : crypto.subtle.deriveKey(
        params,
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
}

async function seal(
  key: CryptoKey,
  bytes: Uint8Array,
  extra: string,
): Promise<Sealed> {
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: bytesOf(extra) },
    key,
    bytes as BufferSource,
  );
  return { iv: encode(iv), data: encode(new Uint8Array(data)) };
}

/** Throws when the key, or what the data is bound to, is not the right one. */
async function unseal(key: CryptoKey, { iv, data }: Sealed, extra: string) {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv), additionalData: bytesOf(extra) },
      key,
      decode(data),
    ),
  );
}

async function squeeze(bytes: Uint8Array, way: "compress" | "decompress") {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(
      way === "compress"
        ? new CompressionStream("gzip")
        : new DecompressionStream("gzip"),
    );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const isEnvelope = (value: unknown): value is Envelope =>
  Boolean(value) &&
  typeof value === "object" &&
  (value as Envelope).enc === 1 &&
  typeof (value as Envelope).keyId === "string";

/** Bound to the person and the neote, so the server cannot swap one row for another. */
const noteBinding = (userId: string, noteId: string, keyId: string) =>
  `neotes note ${userId} ${noteId} ${keyId}`;

/** A neote, compressed and encrypted. Compressed first: encrypted text can't be compressed later. */
export async function lockNote(
  held: HeldKey,
  noteId: string,
  note: Note,
): Promise<Envelope> {
  const bytes = await squeeze(bytesOf(JSON.stringify(note)), "compress");
  const key = await derived(held.key, "notes");
  const sealed = await seal(
    key,
    bytes,
    noteBinding(held.userId, noteId, held.keyId),
  );
  return { enc: 1, keyId: held.keyId, ...sealed };
}

/** Throws when this key can't open it. */
export async function openNote(
  held: HeldKey,
  noteId: string,
  envelope: Envelope,
): Promise<Note> {
  if (envelope.keyId !== held.keyId) throw new Error("Locked with another key");
  const key = await derived(held.key, "notes");
  const bytes = await unseal(
    key,
    envelope,
    noteBinding(held.userId, noteId, held.keyId),
  );
  return JSON.parse(
    new TextDecoder().decode(await squeeze(bytes, "decompress")),
  );
}

export type AccountKind = "private" | "open" | "to_private" | "to_open";

/**
 * A record of the account type that only a device holding the key can make. A device that holds
 * the key goes back to readable sync only when it finds one, so changing a value on the server
 * can never make it upload readable neotes.
 */
export async function sealKind(held: HeldKey, kind: AccountKind) {
  const key = await derived(held.key, "account type");
  const record = JSON.stringify({
    kind,
    keyId: held.keyId,
    userId: held.userId,
  });
  return JSON.stringify(
    await seal(key, bytesOf(record), `neotes kind ${held.userId}`),
  );
}

/** The kind the record says, or null when this key did not make it. */
export async function readKind(
  held: HeldKey,
  sealed: string | null,
): Promise<AccountKind | null> {
  if (!sealed) return null;
  try {
    const key = await derived(held.key, "account type");
    const bytes = await unseal(
      key,
      JSON.parse(sealed),
      `neotes kind ${held.userId}`,
    );
    const record = JSON.parse(new TextDecoder().decode(bytes));
    return record.keyId === held.keyId && record.userId === held.userId
      ? record.kind
      : null;
  } catch {
    return null;
  }
}

// The recovery code: 130 random bits and a 10-bit check, as 7 groups of 4 letters and numbers.

/** Crockford's letters: no I, L, O or U, so nothing is read wrong. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_BYTES = 17;

const bitsOf = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(2).padStart(8, "0")).join("");

async function checkBits(secret: Uint8Array) {
  return bitsOf(await sha256(join(bytesOf("neotes code"), secret))).slice(
    0,
    10,
  );
}

/** A new code, as the person sees it, and the secret it stands for. */
export async function newRecoveryCode() {
  const secret = random(CODE_BYTES);
  secret[CODE_BYTES - 1] &= 0b11000000;
  const bits = bitsOf(secret).slice(0, 130) + (await checkBits(secret));
  let code = "";
  for (let at = 0; at < 140; at += 5)
    code += LETTERS[parseInt(bits.slice(at, at + 5), 2)];
  return { code: code.match(/.{4}/g)!.join(" "), secret };
}

/** The secret in a typed code, or null when it isn't a whole, right code. */
export async function readRecoveryCode(typed: string) {
  const clean = typed
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  if (clean.length !== 28 || [...clean].some((char) => !LETTERS.includes(char)))
    return null;
  const bits = [...clean]
    .map((char) => LETTERS.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  const secret = new Uint8Array(CODE_BYTES);
  const keyBits = bits.slice(0, 130).padEnd(CODE_BYTES * 8, "0");
  for (let at = 0; at < CODE_BYTES; at++)
    secret[at] = parseInt(keyBits.slice(at * 8, at * 8 + 8), 2);
  return (await checkBits(secret)) === bits.slice(130) ? secret : null;
}

async function codeKey(secret: Uint8Array, userId: string) {
  const base = await crypto.subtle.importKey(
    "raw",
    secret as BufferSource,
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: bytesOf(userId),
      info: bytesOf("neotes recovery"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** The account key, locked with the recovery code, as it is kept online. */
export async function wrapWithCode(held: HeldKey, secret: Uint8Array) {
  const key = await codeKey(secret, held.userId);
  return JSON.stringify(
    await seal(key, held.key, `neotes wrapped ${held.keyId}`),
  );
}

/** The account key, or null when the code is not the one it was locked with. */
export async function unwrapWithCode(
  wrapped: string,
  secret: Uint8Array,
  userId: string,
  keyId: string,
): Promise<HeldKey | null> {
  try {
    const key = await codeKey(secret, userId);
    return {
      userId,
      keyId,
      key: await unseal(key, JSON.parse(wrapped), `neotes wrapped ${keyId}`),
    };
  } catch {
    return null;
  }
}

// Approving a new device. Both make a one-time key pair. The new device first commits to its
// public key with a hash, so whoever runs the server can't try a million keys until the 6 digits
// match. The person compares the digits by typing them on the approved device.

export type Side = { pair: CryptoKeyPair; publicKey: string; nonce: string };

export async function newSide(): Promise<Side> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  const publicKey = encode(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  return { pair, publicKey, nonce: encode(random(16)) };
}

export const commitment = async (publicKey: string, nonce: string) =>
  encode(
    await sha256(
      join(bytesOf("neotes commit"), decode(publicKey), decode(nonce)),
    ),
  );

/** The 6 digits both devices show, made from everything both sent. */
export async function approvalDigits(
  newKey: string,
  newNonce: string,
  oldKey: string,
  oldNonce: string,
) {
  const hash = await sha256(
    join(
      bytesOf("neotes digits"),
      decode(newKey),
      decode(newNonce),
      decode(oldKey),
      decode(oldNonce),
    ),
  );
  const number = new DataView(hash.buffer).getUint32(0) % 1_000_000;
  return String(number).padStart(6, "0");
}

async function sharedKey(side: Side, otherPublic: string, requestId: string) {
  const other = await crypto.subtle.importKey(
    "raw",
    decode(otherPublic),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: other },
    side.pair.privateKey,
    256,
  );
  const base = await crypto.subtle.importKey("raw", bits, "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(0),
      info: bytesOf(`neotes approve ${requestId}`),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** On the approved device, once the digits match: the account key for the new device alone. */
export async function wrapForDevice(
  held: HeldKey,
  side: Side,
  newPublic: string,
  requestId: string,
) {
  const key = await sharedKey(side, newPublic, requestId);
  return JSON.stringify(
    await seal(key, held.key, `neotes device ${requestId} ${held.keyId}`),
  );
}

export async function unwrapForDevice(
  wrapped: string,
  side: Side,
  oldPublic: string,
  requestId: string,
  userId: string,
  keyId: string,
): Promise<HeldKey> {
  const key = await sharedKey(side, oldPublic, requestId);
  const raw = await unseal(
    key,
    JSON.parse(wrapped),
    `neotes device ${requestId} ${keyId}`,
  );
  return { userId, keyId, key: raw };
}

// Reminders for the web app, which the server sends on time without being able to read them.

/** Marks a reminder title as encrypted. The phone's service worker knows it. */
export const SEALED_ALERT = "enc1:";

export async function lockAlert(
  held: HeldKey,
  alert: { title: string; body: string },
) {
  const key = await derived(held.key, "alerts");
  const sealed = await seal(
    key,
    bytesOf(JSON.stringify(alert)),
    "neotes alert",
  );
  return `${SEALED_ALERT}${held.keyId}:${sealed.iv}:${sealed.data}`;
}

export async function openAlert(
  raw: Uint8Array,
  keyId: string,
  sealedTitle: string,
) {
  const [, id, iv, data] = sealedTitle.split(":");
  if (id !== keyId) throw new Error("Another key");
  const key = await derived(raw, "alerts");
  return JSON.parse(
    new TextDecoder().decode(await unseal(key, { iv, data }, "neotes alert")),
  ) as {
    title: string;
    body: string;
  };
}

/** A reminder's id, hashed, so the server can't tell which neote or task it is from. */
export async function hideAlertId(held: HeldKey, id: string) {
  const key = await derived(held.key, "alert ids");
  const mac = await crypto.subtle.sign("HMAC", key, bytesOf(id));
  return encode(new Uint8Array(mac).slice(0, 18)).replace(/[+/=]/g, (char) =>
    char === "+" ? "-" : char === "/" ? "_" : "",
  );
}

// Where each device keeps its key: its own small database, so the service worker can read it too
// (public/push-sw.js), and so backup files, which copy the neotes database, never include it.

const STORE = "keys";
const openStore = () =>
  new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open("neotes-lock", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(STORE, { keyPath: "userId" });
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });

async function inStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
) {
  const database = await openStore();
  try {
    return await new Promise<T>((done, fail) => {
      const request = run(database.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => done(request.result as T);
      request.onerror = () => fail(request.error);
    });
  } finally {
    database.close();
  }
}

export const heldKey = (userId: string) =>
  inStore<HeldKey | undefined>("readonly", (store) => store.get(userId)).then(
    (found) => found ?? null,
  );
export const holdKey = (held: HeldKey) =>
  inStore("readwrite", (store) => store.put(held)).then(() => undefined);
export const dropKey = (userId: string) =>
  inStore("readwrite", (store) => store.delete(userId)).then(() => undefined);
