import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, expect, test } from "vitest";
import { createNote, db, updateNote, type Note } from "./db";
import {
  OtherAccount,
  switchAccount,
  sync,
  type Remote,
  type Row,
} from "./sync";

const text = (value: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
});

/** Behaves like supabase/schema.sql, which has its own test. */
class Server implements Remote {
  rows = new Map<string, Row>();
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
  async save(id: string, data: Note | null, baseRev: number) {
    const row = this.rows.get(id);
    if ((row?.rev ?? 0) !== baseRev) {
      return {
        saved: false,
        rev: row?.rev ?? 0,
        data: structuredClone(row?.data ?? null),
      };
    }
    const rev = this.rev + 1;
    this.rows.set(id, { id, rev, data: structuredClone(data) });
    return { saved: true, rev, data: null };
  }
}

const tables = () => [db.notes, db.noteVersions, db.synced, db.syncState];
type Device = Record<string, unknown[]>;
let server: Server;

/** Runs `work` as another device: the same database code with that device's own contents. */
async function on<T>(device: Device, work: () => Promise<T>): Promise<T> {
  for (const table of tables()) {
    await table.clear();
    await (table as Dexie.Table).bulkAdd(device[table.name] ?? []);
  }
  const result = await work();
  for (const table of tables()) device[table.name] = await table.toArray();
  return result;
}
const syncNow = () => sync(server, "me");
const notesOn = (device: Device) => device.notes as Note[];
const tick = () => new Promise((resolve) => setTimeout(resolve, 3));

/** Two devices that both have the note "Plan". */
async function sharedNote() {
  const [laptop, phone]: Device[] = [{}, {}];
  const id = await on(laptop, async () => {
    const id = await createNote("note");
    await tick();
    await updateNote(id, { title: "Plan", content: text("start") });
    await syncNow();
    return id;
  });
  await on(phone, syncNow);
  await tick();
  return { laptop, phone, id };
}

beforeEach(() => {
  server = new Server();
});

test("notes reach the other device, and nothing is sent twice", async () => {
  const { laptop, phone } = await sharedNote();
  await on(laptop, async () => {
    for (const title of ["a", "b", "c"])
      await createNote("todo", { title }).then(async (id) => {
        await tick();
        await updateNote(id, { pinned: true });
      });
    await createNote("note"); // Opened and never used, so it stays here.
    await syncNow();
  });
  await on(phone, syncNow);
  expect(
    notesOn(phone)
      .map((note) => note.title)
      .sort(),
  ).toEqual(["Plan", "a", "b", "c"]);
  const { rev } = server;
  await on(phone, syncNow);
  await on(laptop, syncNow);
  expect(server.rev).toBe(rev);
});

test("changes to different parts of a note are combined", async () => {
  const { laptop, phone, id } = await sharedNote();
  await on(laptop, () => updateNote(id, { content: text("laptop") }));
  await on(phone, async () => {
    await updateNote(id, { pinned: true, title: "Plan #trip" });
    await syncNow();
  });
  await on(laptop, syncNow);
  await on(phone, syncNow);
  for (const device of [laptop, phone]) {
    expect(notesOn(device)).toMatchObject([
      {
        title: "Plan #trip",
        pinned: true,
        content: text("laptop"),
        tags: ["trip"],
      },
    ]);
  }
});

test("the same text changed on two devices keeps both versions, on both devices", async () => {
  const { laptop, phone, id } = await sharedNote();
  await on(laptop, () => updateNote(id, { content: text("laptop") }));
  await on(phone, async () => {
    await updateNote(id, { content: text("phone") });
    await syncNow();
  });
  await on(laptop, syncNow);
  await on(phone, syncNow);
  await on(laptop, syncNow);
  for (const device of [laptop, phone]) {
    expect(notesOn(device)).toHaveLength(2);
    expect(notesOn(device).find((note) => note.id === id)?.content).toEqual(
      text("laptop"),
    );
    expect(notesOn(device).find((note) => note.id !== id)).toMatchObject({
      conflictOf: id,
      content: text("phone"),
    });
  }
});

test("the same change on both devices is not a clash", async () => {
  const { laptop, phone, id } = await sharedNote();
  await on(laptop, () => updateNote(id, { content: text("same") }));
  await on(phone, async () => {
    await updateNote(id, { content: text("same") });
    await syncNow();
  });
  await on(laptop, syncNow);
  expect(notesOn(laptop)).toHaveLength(1);
});

test("a note deleted for good disappears everywhere, unless it was changed meanwhile", async () => {
  const { laptop, phone, id } = await sharedNote();
  await on(laptop, async () => {
    await db.notes.delete(id);
    await syncNow();
  });
  const changed = structuredClone(phone);
  await on(phone, syncNow);
  expect(notesOn(phone)).toEqual([]);

  await on(changed, async () => {
    await updateNote(id, { content: text("still needed") });
    await syncNow();
  });
  await on(laptop, syncNow);
  expect(notesOn(laptop)).toMatchObject([{ content: text("still needed") }]);
});

test("writing in a note brings it back from the other device's Trash", async () => {
  const { laptop, phone, id } = await sharedNote();
  await on(phone, () => updateNote(id, { content: text("more") }));
  await on(laptop, async () => {
    await updateNote(id, { deletedAt: Date.now() });
    await syncNow();
  });
  await on(phone, syncNow);
  await on(laptop, syncNow);
  expect(notesOn(laptop)).toMatchObject([
    { deletedAt: null, content: text("more") },
  ]);
});

test("another account never gets the notes on this device by itself", async () => {
  const { laptop } = await sharedNote();
  const first = server;
  server = new Server();
  const other = () => sync(server, "someone else");
  await on(laptop, async () => {
    await expect(other()).rejects.toMatchObject({ count: 1, unsaved: 0 });
    await expect(other()).rejects.toThrow(OtherAccount);
  });
  expect(server.rows.size).toBe(0);
  expect(notesOn(laptop)).toHaveLength(1);
  // Going back to the first account asks nothing and loses nothing.
  server = first;
  await on(laptop, syncNow);
  expect(notesOn(laptop)).toMatchObject([{ title: "Plan" }]);
});

test("another account gets the notes on this device when the person adds them", async () => {
  const { laptop } = await sharedNote();
  server = new Server();
  await on(laptop, async () => {
    await switchAccount("someone else", "add");
    await sync(server, "someone else");
  });
  expect(server.rows.size).toBe(1);
  expect(notesOn(laptop)).toHaveLength(1);
});

test("removing the last account's notes keeps them online and out of the new account", async () => {
  const { laptop, id } = await sharedNote();
  const first = server;
  const secret = await on(laptop, () =>
    createNote("password", { title: "Mine", deviceOnly: true }),
  );
  server = new Server();
  await on(laptop, async () => {
    await switchAccount("someone else", "remove");
    await sync(server, "someone else");
  });
  expect(server.rows.size).toBe(0);
  expect(notesOn(laptop).map((note) => note.id)).toEqual([secret]);
  expect(first.rows.get(id)?.data).toMatchObject({ title: "Plan" });
});

test("notes the last account does not have yet are never removed", async () => {
  const { laptop, id } = await sharedNote();
  server = new Server();
  await on(laptop, async () => {
    await updateNote(id, { title: "Plan B" });
    await expect(switchAccount("someone else", "remove")).rejects.toMatchObject(
      { count: 1, unsaved: 1 },
    );
    await expect(sync(server, "someone else")).rejects.toThrow(OtherAccount);
  });
  expect(notesOn(laptop)).toMatchObject([{ title: "Plan B" }]);
  expect(server.rows.size).toBe(0);
});

test("Quick capture lines from both devices end up on both", async () => {
  const { gatherCaptures, linesOf, saveCapture } = await import("./captureTo");
  const { QUICK_ID } = await import("./db");
  const [laptop, phone]: Device[] = [{}, {}];
  await on(laptop, async () => {
    await saveCapture("from laptop", "quick");
    await syncNow();
  });
  await on(phone, async () => {
    await saveCapture("from phone", "quick");
    await syncNow();
    await gatherCaptures();
    await syncNow();
  });
  await on(laptop, syncNow);
  for (const device of [laptop, phone]) {
    const pages = notesOn(device).filter((note) => !note.deletedAt);
    expect(pages.map((note) => note.id)).toEqual([QUICK_ID]);
    expect(linesOf(pages[0].content).sort()).toEqual([
      "from laptop",
      "from phone",
    ]);
  }
});

test("a neote the server refuses does not stop the others", async () => {
  const save = server.save.bind(server);
  server.save = async (id, data, baseRev) => {
    if (data?.title === "refused") throw new Error("refused");
    return save(id, data, baseRev);
  };
  const laptop: Device = {};
  await expect(
    on(laptop, async () => {
      for (const title of ["refused", "fine"]) {
        const id = await createNote("note");
        await tick();
        await updateNote(id, { title });
      }
      await syncNow();
    }),
  ).rejects.toThrow("refused");
  expect([...server.rows.values()].map((row) => row.data?.title)).toEqual([
    "fine",
  ]);
});

test("a time set on one device and words changed on the other go together", async () => {
  const item = (words: string, due: string | null) => ({
    type: "doc",
    content: [
      {
        type: "taskList",
        content: [
          {
            type: "taskItem",
            attrs: { checked: false, due },
            content: [
              { type: "paragraph", content: [{ type: "text", text: words }] },
            ],
          },
        ],
      },
    ],
  });
  const { laptop, phone, id } = await sharedNote();
  await on(laptop, async () => {
    await updateNote(id, { content: item("alarm test", null) });
    await syncNow();
  });
  await on(phone, syncNow);
  await tick();
  await on(laptop, () =>
    updateNote(id, { content: item("alarm test", "2026-12-23T00:17") }),
  );
  await on(phone, async () => {
    await updateNote(id, { content: item("alarm test whee whoo", null) });
    await syncNow();
  });
  await on(laptop, syncNow);
  await on(phone, syncNow);
  for (const device of [laptop, phone]) {
    expect(notesOn(device)).toHaveLength(1);
    expect(notesOn(device)[0].content).toEqual(
      item("alarm test whee whoo", "2026-12-23T00:17"),
    );
  }
});

test("a neote deleted for good comes back from a backup on every device", async () => {
  const { makeBackup, planRestore, restore } = await import("./backup");
  const { deleteForever } = await import("./db");
  const { laptop, phone, id } = await sharedNote();
  const backup = await on(laptop, () => makeBackup());
  await on(laptop, async () => {
    await deleteForever([id]);
    await syncNow();
  });
  await on(phone, syncNow);
  expect(notesOn(phone)).toEqual([]);

  await on(laptop, async () => {
    const plan = await planRestore(backup);
    expect(plan.missing.map((note) => note.id)).toEqual([id]);
    await restore(plan);
    await syncNow();
    await syncNow();
  });
  await on(phone, syncNow);
  for (const device of [laptop, phone])
    expect(notesOn(device)).toMatchObject([{ id, title: "Plan" }]);
});

test("a restore keeps both versions when a neote changed since the backup", async () => {
  const { makeBackup, planRestore, restore } = await import("./backup");
  const { laptop, id } = await sharedNote();
  await on(laptop, async () => {
    const backup = await makeBackup();
    await updateNote(id, { content: text("newer") });
    const plan = await planRestore(backup);
    expect([plan.missing.length, plan.differ.length, plan.same]).toEqual([
      0, 1, 0,
    ]);
    await restore(plan);
  });
  expect(
    notesOn(laptop)
      .map((note) => note.title)
      .sort(),
  ).toEqual(["Plan", "Plan (from backup)"]);
  expect(notesOn(laptop).find((note) => note.id === id)?.content).toEqual(
    text("newer"),
  );
});

test("signing out with Remove takes synced neotes off, keeps phone-only passwords unless asked", async () => {
  const { removeLocalCopy, unsentCount, deviceOnlyCount } =
    await import("./sync");
  await db.delete();
  await db.open();
  const server = new Server();
  const kept = await createNote("note");
  await updateNote(kept, { content: text("online") });
  const secret = await createNote("password", { deviceOnly: true });
  await sync(server, "user-1");
  expect(await unsentCount()).toBe(0);
  expect(await deviceOnlyCount()).toBe(1);

  // A change not online yet stops it.
  await updateNote(kept, { content: text("changed offline") });
  expect(await unsentCount()).toBe(1);
  await expect(removeLocalCopy(false)).rejects.toBeInstanceOf(OtherAccount);
  expect(await db.notes.get(kept)).toBeTruthy();

  await sync(server, "user-1");
  await removeLocalCopy(false);
  expect(await db.notes.get(kept)).toBeUndefined();
  expect(await db.notes.get(secret)).toBeTruthy();
  expect(await db.syncState.get("state")).toBeUndefined();

  // Another account signs in next: no "another account" question, and the password stays local.
  await sync(new Server(), "user-2");
  expect(await db.notes.get(secret)).toBeTruthy();

  // The first account comes back: its neote returns.
  await removeLocalCopy(false);
  await sync(server, "user-1");
  expect((await db.notes.get(kept))?.content).toEqual(text("changed offline"));

  await removeLocalCopy(true);
  expect(await db.notes.get(secret)).toBeUndefined();
});

test("neotes from an account that may be gone are never called safe online", async () => {
  const { markAccountGone } = await import("./sync");
  await db.delete();
  await db.open();
  const id = await createNote("note");
  await updateNote(id, { content: text("only copy") });
  await sync(new Server(), "gone-user");
  await updateNote(id, { content: text("changed after") });
  await markAccountGone();

  const asked = await sync(new Server(), "new-user").catch((error) => error);
  expect(asked).toBeInstanceOf(OtherAccount);
  expect(asked.maybeGone).toBe(true);
  // The person was told this deletes them for good, so unsent changes do not block it.
  await switchAccount("new-user", "remove");
  expect(await db.notes.get(id)).toBeUndefined();
});
