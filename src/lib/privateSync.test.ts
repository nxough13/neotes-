import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, expect, test } from "vitest";
import { createNote, db, updateNote, type Note } from "./db";
import {
  isEnvelope,
  newAccountKey,
  newKeyId,
  sealKind,
  type HeldKey,
} from "./lock";
import {
  CantOpen,
  convertAll,
  lockedRemote,
  planFor,
  type LockRow,
  type RawRemote,
  type RawRow,
} from "./privateSync";
import { sync } from "./sync";

const me = "00000000-0000-4000-8000-00000000000a";
const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

/** Behaves like save_note in supabase/private-accounts.sql, which has its own test. */
class Server implements RawRemote {
  rows = new Map<string, RawRow>();
  lock: LockRow = {
    kind: "none",
    key_id: null,
    wrapped_key: null,
    sealed_kind: null,
  };
  get rev() {
    return Math.max(0, ...[...this.rows.values()].map((row) => row.rev));
  }
  async changesAfter(rev: number) {
    return structuredClone(
      [...this.rows.values()]
        .filter((row) => row.rev > rev)
        .sort((a, b) => a.rev - b.rev),
    ).slice(0, 2);
  }
  async row(id: string) {
    return structuredClone(this.rows.get(id) ?? null);
  }
  async save(id: string, data: unknown, baseRev: number) {
    const locked = isEnvelope(data);
    const { kind, key_id } = this.lock;
    if (data !== null) {
      if (kind === "private" && !(locked && data.keyId === key_id))
        throw new Error("Private Account: this neote must be encrypted");
      if ((kind === "none" || kind === "open") && locked)
        throw new Error("Open Account: this neote must not be encrypted");
    }
    const row = this.rows.get(id);
    if ((row?.rev ?? 0) !== baseRev)
      return {
        saved: false,
        rev: row?.rev ?? 0,
        data: structuredClone(row?.data ?? null),
      };
    const rev = this.rev + 1;
    this.rows.set(id, { id, rev, data: structuredClone(data) });
    return { saved: true, rev, data: null };
  }
  readableText() {
    return JSON.stringify([...this.rows.values()]);
  }
}

const tables = () => [db.notes, db.noteVersions, db.synced, db.syncState];
type Device = Record<string, unknown[]>;
let server: Server;

async function on<T>(device: Device, work: () => Promise<T>): Promise<T> {
  for (const table of tables()) {
    await table.clear();
    await (table as Dexie.Table).bulkAdd(device[table.name] ?? []);
  }
  const result = await work();
  for (const table of tables()) device[table.name] = await table.toArray();
  return result;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 3));
const notesOn = (device: Device) => device.notes as Note[];

/** One sync, the way cloud.ts does it: the plan first, then sync through the lock. */
async function syncAs(held: HeldKey | null) {
  const plan = await planFor(
    server.lock,
    held,
    async () => server.rows.size > 0,
  );
  if (!plan.sync) return plan.need;
  await sync(lockedRemote(server, plan), me);
  return "synced";
}

/** What start_private and finish_switch do on the server. */
async function goPrivate(held: HeldKey) {
  server.lock = {
    kind: "to_private",
    key_id: held.keyId,
    wrapped_key: "w",
    sealed_kind: null,
  };
  await convertAll(server, held, "to_private", () => {});
  server.lock = {
    ...server.lock,
    kind: "private",
    sealed_kind: await sealKind(held, "private"),
  };
}
async function goOpen(held: HeldKey) {
  server.lock = {
    ...server.lock,
    kind: "to_open",
    sealed_kind: await sealKind(held, "to_open"),
  };
  await convertAll(server, held, "to_open", () => {});
  server.lock = {
    ...server.lock,
    kind: "open",
    sealed_kind: await sealKind(held, "open"),
  };
}
const newHeld = (): HeldKey => ({
  userId: me,
  keyId: newKeyId(),
  key: newAccountKey(),
});

beforeEach(() => {
  server = new Server();
});

test("a new account chooses before anything is uploaded; one that already synced keeps syncing", async () => {
  const laptop: Device = {};
  await on(laptop, async () => {
    const id = await createNote("note");
    await tick();
    await updateNote(id, { title: "Bio finals" });
    expect(await syncAs(null)).toBe("choose");
  });
  expect(server.rows.size).toBe(0);
  server.lock.kind = "open";
  expect(await on(laptop, () => syncAs(null))).toBe("synced");
  expect(server.rows.size).toBe(1);
  server.lock.kind = "none";
  expect(await planFor(server.lock, null, async () => true)).toMatchObject({
    sync: true,
    offerChoice: true,
  });
});

test("in a Private Account nothing readable is online, and the other device gets every edit", async () => {
  const held = newHeld();
  const [laptop, phone]: Device[] = [{}, {}];
  server.lock.kind = "open";
  const id = await on(laptop, async () => {
    const id = await createNote("note");
    await tick();
    await updateNote(id, {
      title: "Bio finals",
      content: text("Math quiz at 3 PM"),
    });
    await syncAs(null);
    return id;
  });
  await on(phone, () => syncAs(null));
  await goPrivate(held);
  expect(server.readableText()).not.toContain("Bio finals");
  expect(server.readableText()).not.toContain("Math quiz");

  // The phone has no key yet, so it sends nothing and waits to be approved.
  await on(phone, async () => {
    await updateNote(id, { title: "Bio finals #exam" });
    expect(await syncAs(null)).toBe("approve");
  });
  expect(server.readableText()).not.toContain("#exam");

  // Approved: its waiting edit goes up locked, merged with the laptop's, with no conflict copies.
  await on(laptop, async () => {
    await updateNote(id, { content: text("Math quiz at 4 PM") });
    expect(await syncAs(held)).toBe("synced");
  });
  await on(phone, () => syncAs(held));
  await on(laptop, () => syncAs(held));
  for (const device of [laptop, phone]) {
    expect(notesOn(device)).toHaveLength(1);
    expect(notesOn(device)[0]).toMatchObject({
      title: "Bio finals #exam",
      content: text("Math quiz at 4 PM"),
    });
  }
  expect(server.readableText()).not.toContain("Bio finals");
});

test("an offline edit survives Private, Open and Private again with a new key, with no duplicates", async () => {
  const first = newHeld();
  const [laptop, phone]: Device[] = [{}, {}];
  server.lock.kind = "open";
  const id = await on(laptop, async () => {
    const id = await createNote("note");
    await tick();
    await updateNote(id, { title: "Plan", content: text("start") });
    await syncAs(null);
    return id;
  });
  await on(phone, () => syncAs(null));
  await on(phone, () => updateNote(id, { content: text("written offline") }));

  await goPrivate(first);
  await on(laptop, () => syncAs(first));
  await goOpen(first);
  // The laptop forgets the key once a record sealed with it says the account is open.
  expect(await planFor(server.lock, first, async () => true)).toMatchObject({
    forgetKey: true,
  });
  const second = newHeld();
  await goPrivate(second);
  expect(server.readableText()).not.toContain("Plan");

  // The phone held the first key: it doesn't fit, so it asks to be approved again.
  expect(await on(phone, () => syncAs(first))).toBe("approve");
  await on(phone, () => syncAs(second));
  await on(laptop, () => syncAs(second));
  for (const device of [laptop, phone]) {
    expect(notesOn(device)).toHaveLength(1);
    expect(notesOn(device)[0].content).toEqual(text("written offline"));
  }
  expect([...server.rows.values()].every((row) => isEnvelope(row.data))).toBe(
    true,
  );
});

test("a switch stopped halfway continues later, and what was done stays done", async () => {
  const held = newHeld();
  server.lock.kind = "open";
  await on({}, async () => {
    for (const title of ["a", "b", "c"]) {
      const id = await createNote("note");
      await tick();
      await updateNote(id, { title });
    }
    await syncAs(null);
  });
  server.lock = {
    kind: "to_private",
    key_id: held.keyId,
    wrapped_key: "w",
    sealed_kind: null,
  };
  const real = server.save.bind(server);
  let saves = 0;
  server.save = async (...args) => {
    if (++saves > 1) throw new Error("Failed to fetch");
    return real(...args);
  };
  const seen: number[] = [];
  await expect(
    convertAll(server, held, "to_private", (done) => seen.push(done)),
  ).rejects.toThrow();
  expect(
    [...server.rows.values()].filter((row) => isEnvelope(row.data)),
  ).toHaveLength(1);
  server.save = real;
  await convertAll(server, held, "to_private", (done, total) =>
    seen.push(done * 10 + total),
  );
  expect(seen.at(-1)).toBe(33);
  expect([...server.rows.values()].every((row) => isEnvelope(row.data))).toBe(
    true,
  );
});

test("a device holding the key never goes back to readable sync on the server's word alone", async () => {
  const held = newHeld();
  // Someone changed the account type on the server, without a record sealed with the key.
  for (const lock of [
    { kind: "open", key_id: held.keyId, wrapped_key: null, sealed_kind: null },
    {
      kind: "open",
      key_id: held.keyId,
      wrapped_key: null,
      sealed_kind: await sealKind(newHeld(), "open"),
    },
    {
      kind: "to_open",
      key_id: held.keyId,
      wrapped_key: null,
      sealed_kind: "made up",
    },
    { kind: "none", key_id: null, wrapped_key: null, sealed_kind: null },
  ] as LockRow[]) {
    expect(await planFor(lock, held, async () => true)).toEqual({
      sync: false,
      need: "unsure",
    });
  }
});

test("a locked neote this device can't open stops sync, and is never taken as deleted", async () => {
  const held = newHeld();
  const device: Device = {};
  server.lock.kind = "open";
  await on(device, async () => {
    const id = await createNote("note");
    await tick();
    await updateNote(id, { title: "Keep me" });
    await syncAs(null);
  });
  await goPrivate(held);
  const wrong = { ...newHeld(), keyId: held.keyId };
  await expect(on(device, () => syncAs(wrong))).rejects.toBeInstanceOf(
    CantOpen,
  );
  expect(notesOn(device)).toHaveLength(1);
  expect(notesOn(device)[0].title).toBe("Keep me");
});
