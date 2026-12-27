import "fake-indexeddb/auto";
import { expect, test } from "vitest";
import type { Note } from "./db";
import {
  approvalDigits,
  commitment,
  dropKey,
  heldKey,
  hideAlertId,
  holdKey,
  lockAlert,
  lockNote,
  newAccountKey,
  newKeyId,
  newRecoveryCode,
  newSide,
  openAlert,
  openNote,
  readKind,
  readRecoveryCode,
  sealKind,
  unwrapForDevice,
  unwrapWithCode,
  wrapForDevice,
  wrapWithCode,
  type HeldKey,
} from "./lock";

const ann = "00000000-0000-4000-8000-00000000000a";
const held = (): HeldKey => ({
  userId: ann,
  keyId: newKeyId(),
  key: newAccountKey(),
});
const note = (title: string): Note => ({
  id: "n1",
  type: "note",
  title,
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Math quiz at 3 PM ".repeat(50) }],
      },
    ],
  },
  color: null,
  pinned: false,
  tags: [],
  createdAt: 1,
  updatedAt: 2,
  deletedAt: null,
});

test("a neote locked online can't be read, and opens with the key", async () => {
  const key = held();
  const envelope = await lockNote(key, "n1", note("Bio finals"));
  const online = JSON.stringify(envelope);
  expect(online).not.toContain("Bio finals");
  expect(online).not.toContain("Math quiz");
  // Compressed first, so a long neote takes less space than its readable form.
  expect(online.length).toBeLessThan(JSON.stringify(note("Bio finals")).length);
  expect(await openNote(key, "n1", envelope)).toEqual(note("Bio finals"));
});

test("a locked neote can't be opened with another key, or moved to another neote or person", async () => {
  const key = held();
  const envelope = await lockNote(key, "n1", note("Bio finals"));
  await expect(openNote(held(), "n1", envelope)).rejects.toThrow();
  await expect(
    openNote({ ...held(), keyId: key.keyId }, "n1", envelope),
  ).rejects.toThrow();
  await expect(openNote(key, "n2", envelope)).rejects.toThrow();
  await expect(
    openNote({ ...key, userId: "someone else" }, "n1", envelope),
  ).rejects.toThrow();
});

test("the recovery code opens the account key, with any spacing or letter case", async () => {
  const key = held();
  const { code, secret } = await newRecoveryCode();
  expect(code).toMatch(/^([0-9A-Z]{4} ){6}[0-9A-Z]{4}$/);
  const wrapped = await wrapWithCode(key, secret);
  const typed = await readRecoveryCode(code.toLowerCase().replace(/ /g, ""));
  expect(typed).toEqual(secret);
  expect(await unwrapWithCode(wrapped, typed!, ann, key.keyId)).toEqual(key);
});

test("a code with a typo is caught, and another code doesn't open the key", async () => {
  const { code, secret } = await newRecoveryCode();
  const wrapped = await wrapWithCode(held(), secret);
  const last = code.at(-1) === "A" ? "B" : "A";
  expect(await readRecoveryCode(code.slice(0, -1) + last)).toBeNull();
  expect(await readRecoveryCode(code.slice(0, -2))).toBeNull();
  const other = await newRecoveryCode();
  expect(await unwrapWithCode(wrapped, other.secret, ann, "x")).toBeNull();
});

test("only the key's own record can say the account is open again", async () => {
  const key = held();
  expect(await readKind(key, await sealKind(key, "to_open"))).toBe("to_open");
  expect(await readKind(key, await sealKind(held(), "open"))).toBeNull();
  // An old record from an earlier key doesn't count either.
  const old = { ...key, keyId: newKeyId() };
  expect(await readKind(key, await sealKind(old, "open"))).toBeNull();
  expect(await readKind(key, null)).toBeNull();
  expect(await readKind(key, "nonsense")).toBeNull();
});

test("approving a device: both show the same digits, and only the new device gets the key", async () => {
  const key = held();
  const fresh = await newSide();
  const commit = await commitment(fresh.publicKey, fresh.nonce);
  const approved = await newSide();
  // The new device reveals its key after the approved one answered; the hash must match.
  expect(await commitment(fresh.publicKey, fresh.nonce)).toBe(commit);
  const shownNew = await approvalDigits(
    fresh.publicKey,
    fresh.nonce,
    approved.publicKey,
    approved.nonce,
  );
  const shownOld = await approvalDigits(
    fresh.publicKey,
    fresh.nonce,
    approved.publicKey,
    approved.nonce,
  );
  expect(shownNew).toMatch(/^\d{6}$/);
  expect(shownNew).toBe(shownOld);
  const wrapped = await wrapForDevice(key, approved, fresh.publicKey, "r1");
  expect(
    await unwrapForDevice(
      wrapped,
      fresh,
      approved.publicKey,
      "r1",
      ann,
      key.keyId,
    ),
  ).toEqual(key);
  // A device in the middle, with its own key pair, gets nothing.
  const middle = await newSide();
  await expect(
    unwrapForDevice(wrapped, middle, approved.publicKey, "r1", ann, key.keyId),
  ).rejects.toThrow();
  // Someone else's key in the middle makes other digits.
  expect(
    await approvalDigits(
      middle.publicKey,
      fresh.nonce,
      approved.publicKey,
      approved.nonce,
    ),
  ).not.toBe(shownNew);
});

test("reminders are sent locked, and their ids hide which neote they come from", async () => {
  const key = held();
  const sealed = await lockAlert(key, {
    title: "Math quiz",
    body: "At 3:00 PM",
  });
  expect(sealed).not.toContain("Math");
  expect(sealed.length).toBeLessThan(1500);
  expect(await openAlert(key.key, key.keyId, sealed)).toEqual({
    title: "Math quiz",
    body: "At 3:00 PM",
  });
  const id = await hideAlertId(key, "n1/task-3");
  expect(id).not.toContain("n1");
  expect(id).toBe(await hideAlertId(key, "n1/task-3"));
  expect(id).not.toBe(await hideAlertId(key, "n1/task-4"));
});

test("each device keeps its key by account, and can forget it", async () => {
  const key = held();
  expect(await heldKey(ann)).toBeNull();
  await holdKey(key);
  expect(await heldKey(ann)).toEqual(key);
  await dropKey(ann);
  expect(await heldKey(ann)).toBeNull();
});
