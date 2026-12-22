import { hasUnsaved, saveNow } from "./autosave";
import { db, isUntouched, keepVersion, syncableId, type Note } from "./db";
import { findTags } from "./noteText";
import { same } from "./same";

/** A note online. `data` is null once it is deleted for good. See supabase/schema.sql. */
export type Row = { id: string; rev: number; data: Note | null };

export type Remote = {
  /** Rows changed after `rev`, oldest change first. An empty list means there are no more. */
  changesAfter(rev: number): Promise<Row[]>;
  /** Saves on top of `baseRev`, or returns the newer copy that is in the way. */
  save(
    id: string,
    data: Note | null,
    baseRev: number,
  ): Promise<{ saved: boolean; rev: number; data: Note | null }>;
};

/** Brings this device and the online copy in line. Throws when the connection fails. */
export async function sync(remote: Remote, userId: string) {
  await saveNow();
  await matchAccount(userId);
  await pull(remote);
  await push(remote);
}

/** What was synced with another account says nothing about this one. */
async function matchAccount(userId: string) {
  await db.transaction("rw", db.synced, db.syncState, async () => {
    const state = await db.syncState.get("state");
    if (state?.userId === userId) return;
    await db.synced.clear();
    await db.syncState.put({ key: "state", userId, cursor: 0 });
  });
}

async function pull(remote: Remote) {
  let { cursor } = (await db.syncState.get("state"))!;
  for (;;) {
    const rows = await remote.changesAfter(cursor);
    if (rows.length === 0) return;
    for (const row of rows) {
      if (hasUnsaved(row.id)) await saveNow();
      // Still being typed in. The next sync continues from here.
      if (hasUnsaved(row.id)) return;
      const known = await db.synced.get(row.id);
      if (!known || known.rev < row.rev) await receive(row);
      cursor = row.rev;
      await db.syncState.update("state", { cursor });
    }
  }
}

async function push(remote: Remote) {
  const known = new Map(
    (await db.synced.toArray()).map((entry) => [entry.id, entry]),
  );
  const notes = await db.notes.toArray();
  // One neote that cannot be saved does not hold up the rest. The first problem is reported after.
  let problem: unknown = null;
  const trySend = async (id: string) => {
    try {
      await send(remote, id);
    } catch (error) {
      problem ??= error;
    }
  };
  for (const note of notes) {
    if (note.deviceOnly || !syncableId(note.id)) continue;
    const entry = known.get(note.id);
    if (entry ? entry.base?.updatedAt !== note.updatedAt : !isUntouched(note)) {
      await trySend(note.id);
    }
  }

  const here = new Set(notes.map((note) => note.id));
  for (const id of known.keys()) {
    if (!here.has(id)) await trySend(id);
  }
  if (problem) throw problem;
}

/** Sends a note as it is now. A note that is gone here is deleted online too. */
async function send(remote: Remote, id: string) {
  // More than one try is only needed when another device saves at the same moment.
  for (let tries = 0; tries < 3; tries++) {
    const note = (await db.notes.get(id)) ?? null;
    const rev = (await db.synced.get(id))?.rev ?? 0;
    const result = await remote.save(id, note, rev);
    if (result.saved) {
      if (note) await db.synced.put({ id, rev: result.rev, base: note });
      else await db.synced.delete(id);
      return;
    }
    await receive({ id, rev: result.rev, data: result.data });
    // Deleted here, but changed on another device: that change wins.
    if (!note) return;
  }
}

/** Takes in a copy from another device, merging it with what was changed here. */
async function receive({ id, rev, data }: Row) {
  await db.transaction("rw", db.notes, db.noteVersions, db.synced, async () => {
    const base = (await db.synced.get(id))?.base ?? null;
    const local = await db.notes.get(id);
    // A note made here and never touched, such as the empty Quick capture page, has nothing to keep.
    const changedHere =
      local &&
      base?.updatedAt !== local.updatedAt &&
      !(!base && isUntouched(local));

    if (!data) {
      if (changedHere) {
        await db.synced.put({ id, rev, base: null });
      } else {
        await db.notes.delete(id);
        await db.noteVersions.where("noteId").equals(id).delete();
        await db.synced.delete(id);
      }
      return;
    }

    if (local && !same(local.content, data.content))
      await keepVersion(local, 0);
    await db.synced.put({ id, rev, base: data });
    if (!changedHere) {
      await db.notes.put(data);
      return;
    }
    const { merged, clash } = merge(base, local, data);
    await db.notes.put(merged);
    if (clash) {
      await db.notes.add({
        ...data,
        id: crypto.randomUUID(),
        conflictOf: id,
        pinned: false,
        updatedAt: Date.now(),
      });
    }
  });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * Joins two edits of the same piece of a page, part by part. A part changed on one side only takes
 * that change. A part changed on both sides in different ways, or lists that grew or shrank on both
 * sides, is a clash.
 */
export function mergeParts(
  base: unknown,
  local: unknown,
  remote: unknown,
): { value: unknown; clash: boolean } {
  if (same(local, remote) || same(base, remote))
    return { value: local, clash: false };
  if (same(base, local)) return { value: remote, clash: false };
  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
    if (base.length !== local.length || base.length !== remote.length)
      return { value: local, clash: true };
    const parts = base.map((part, index) =>
      mergeParts(part, local[index], remote[index]),
    );
    return {
      value: parts.map((part) => part.value),
      clash: parts.some((part) => part.clash),
    };
  }
  if (
    isObject(base) &&
    isObject(local) &&
    isObject(remote) &&
    base.type === local.type &&
    base.type === remote.type
  ) {
    const value: Record<string, unknown> = {};
    let clash = false;
    for (const key of new Set([
      ...Object.keys(base),
      ...Object.keys(local),
      ...Object.keys(remote),
    ])) {
      const part = mergeParts(base[key], local[key], remote[key]);
      clash ||= part.clash;
      if (part.value !== undefined) value[key] = part.value;
    }
    return { value, clash };
  }
  return { value: local, clash: true };
}

const mergedFields = [
  "type",
  "title",
  "content",
  "color",
  "pinned",
  "examDate",
  "deletedAt",
  "archivedAt",
  "template",
  "conflictOf",
] as const;

/**
 * Combines two edits of the same note. Where only one device changed something, that change is
 * kept. `clash` means both changed the same text; then this device's text is used, and the caller
 * keeps the other one as a separate note.
 */
export function merge(base: Note | null, local: Note, remote: Note) {
  const changed = (note: Note, field: (typeof mergedFields)[number]) =>
    !base || !same(note[field], base[field]);
  const changedText = (note: Note) =>
    changed(note, "title") || changed(note, "content");

  const merged: Note = { ...remote };
  for (const field of mergedFields) {
    if (changed(local, field)) Object.assign(merged, { [field]: local[field] });
  }
  // Changes to different parts of the page, such as a time set on one device and the words
  // changed on the other, go together. Only the same part changed both ways is a clash.
  let contentClash = false;
  if (
    changed(local, "content") &&
    changed(remote, "content") &&
    !same(local.content, remote.content)
  ) {
    // With nothing in common to compare with, two different pages are a clash.
    const joined = base
      ? mergeParts(base.content, local.content, remote.content)
      : { value: local.content, clash: true };
    if (joined.clash) contentClash = true;
    else merged.content = joined.value as Note["content"];
  }
  const clash =
    contentClash ||
    (changed(local, "title") &&
      changed(remote, "title") &&
      !same(local.title, remote.title));

  // Moved to the Trash on one device while the other was still writing in it: keep it.
  const writtenElsewhere = local.deletedAt ? remote : local;
  if (!local.deletedAt !== !remote.deletedAt && changedText(writtenElsewhere)) {
    merged.deletedAt = null;
  }
  merged.tags = findTags(merged.title, merged.content);

  const nothingToSend = mergedFields.every((field) =>
    same(merged[field], remote[field]),
  );
  if (!nothingToSend)
    merged.updatedAt = Math.max(Date.now(), remote.updatedAt + 1);
  return { merged, clash };
}
