/**
 * Web Push, by the standards (RFC 8291 encryption, "aes128gcm", and RFC 8292 VAPID), with only
 * the Web Crypto that Cloudflare Workers have. Checked by decrypting in worker/webpush.test.ts.
 */
const subtle = crypto.subtle;
const enc = new TextEncoder();

export const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const fromBase64url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) =>
    char.charCodeAt(0),
  );

const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number,
) {
  const key = await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info },
      key,
      length * 8,
    ),
  );
}

/** The message body, readable only by the phone that made `p256dh` and `auth`. */
export async function encrypt(payload: string, p256dh: string, auth: string) {
  const phoneKey = fromBase64url(p256dh);
  const secret = fromBase64url(auth);
  const mine = (await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as CryptoKeyPair;
  const myKey = new Uint8Array(
    (await subtle.exportKey("raw", mine.publicKey)) as ArrayBuffer,
  );
  const phone = await subtle.importKey(
    "raw",
    phoneKey,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await subtle.deriveBits(
      { name: "ECDH", public: phone },
      mine.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(
    secret,
    shared,
    join(enc.encode("WebPush: info\0"), phoneKey, myKey),
    32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(
    salt,
    ikm,
    enc.encode("Content-Encoding: aes128gcm\0"),
    16,
  );
  const nonce = await hkdf(
    salt,
    ikm,
    enc.encode("Content-Encoding: nonce\0"),
    12,
  );
  // One record, ended with 2.
  const plain = join(enc.encode(payload), new Uint8Array([2]));
  const key = await subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain),
  );
  const header = new Uint8Array(21);
  header.set(salt);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = myKey.length;
  return join(header, myKey, sealed);
}

/** The signed note that says the message comes from Neotes's server. */
export async function vapid(
  endpoint: string,
  privateJwk: JsonWebKey,
  contact: string,
) {
  const key = await subtle.importKey(
    "jwk",
    { ...privateJwk, key_ops: ["sign"] },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const part = (value: object) => base64url(enc.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: contact,
  })}`;
  const signature = new Uint8Array(
    await subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      enc.encode(unsigned),
    ),
  );
  const publicKey = join(
    new Uint8Array([4]),
    fromBase64url(privateJwk.x!),
    fromBase64url(privateJwk.y!),
  );
  return `vapid t=${unsigned}.${base64url(signature)}, k=${base64url(publicKey)}`;
}

export async function pushRequest(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: object,
  privateJwk: JsonWebKey,
  contact: string,
) {
  return {
    url: subscription.endpoint,
    init: {
      method: "POST",
      headers: {
        Authorization: await vapid(subscription.endpoint, privateJwk, contact),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: "3600",
        Urgency: "high",
      },
      body: await encrypt(
        JSON.stringify(payload),
        subscription.p256dh,
        subscription.auth,
      ),
    } satisfies RequestInit,
  };
}
