import { webcrypto } from "node:crypto";
import { expect, test } from "vitest";
import { base64url, fromBase64url, pushRequest } from "./webpush";

const subtle = webcrypto.subtle as SubtleCrypto;

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: string | Uint8Array,
  length: number,
) {
  const key = await subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bytes =
    typeof info === "string" ? new TextEncoder().encode(info) : info;
  return new Uint8Array(
    await subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info: bytes },
      key,
      length * 8,
    ),
  );
}

test("a phone can read the message, and the signature checks out", async () => {
  // The phone's side, as a browser makes it.
  const phone = (await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  )) as CryptoKeyPair;
  const phoneKey = new Uint8Array(
    (await subtle.exportKey("raw", phone.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  // The server's push key.
  const server = (await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = await subtle.exportKey("jwk", server.privateKey);

  const { init } = await pushRequest(
    {
      endpoint: "https://fcm.googleapis.com/fcm/send/x",
      p256dh: base64url(phoneKey),
      auth: base64url(auth),
    },
    { title: "Laundry", body: "At 3:00 PM" },
    jwk,
    "https://neotes.neotes.workers.dev",
  );

  const body = init.body;
  const salt = body.slice(0, 16);
  expect(new DataView(body.buffer).getUint32(16)).toBe(4096);
  const serverKey = body.slice(21, 21 + body[20]);
  const sealed = body.slice(21 + body[20]);
  const theirs = await subtle.importKey(
    "raw",
    serverKey,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await subtle.deriveBits(
      { name: "ECDH", public: theirs },
      phone.privateKey,
      256,
    ),
  );
  const info = new Uint8Array([
    ...new TextEncoder().encode("WebPush: info\0"),
    ...phoneKey,
    ...serverKey,
  ]);
  const ikm = await hkdf(auth, shared, info, 32);
  const cek = await hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16);
  const nonce = await hkdf(salt, ikm, "Content-Encoding: nonce\0", 12);
  const key = await subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(
    await subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, sealed),
  );
  expect(plain.at(-1)).toBe(2);
  expect(JSON.parse(new TextDecoder().decode(plain.slice(0, -1)))).toEqual({
    title: "Laundry",
    body: "At 3:00 PM",
  });

  const [, token, k] = init.headers.Authorization.match(
    /^vapid t=(.+), k=(.+)$/,
  )!;
  const [head, claims, signature] = token.split(".");
  expect(
    JSON.parse(atob(claims.replace(/-/g, "+").replace(/_/g, "/"))),
  ).toMatchObject({
    aud: "https://fcm.googleapis.com",
  });
  const verifyKey = await subtle.importKey(
    "raw",
    fromBase64url(k),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  expect(
    await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      verifyKey,
      fromBase64url(signature),
      new TextEncoder().encode(`${head}.${claims}`),
    ),
  ).toBe(true);
  expect(init.headers["Content-Encoding"]).toBe("aes128gcm");
});
