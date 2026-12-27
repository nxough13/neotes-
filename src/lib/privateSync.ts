import type { Note } from "./db";
import {
  isEnvelope,
  lockNote,
  openNote,
  readKind,
  type AccountKind,
  type HeldKey,
} from "./lock";
import { same } from "./same";
import type { Remote, Row } from "./sync";

/**
 * Where encryption meets sync. Neotes are locked and unlocked on their way out and in, so the merge
 * code in sync.ts keeps working on readable neotes. See supabase/private-accounts.sql.
 */

export type Kind = AccountKind | "none";
export type LockRow = {
  kind: Kind;
  key_id: string | null;
  wrapped_key: string | null;
  sealed_kind: string | null;
};
/** A row as the server keeps it: a readable neote, a locked one, or null once deleted. */
export type RawRow = { id: string; rev: number; data: unknown };
export interface RawRemote {
  changesAfter(rev: number): Promise<RawRow[]>;
  save(
    id: string,
    data: unknown,
    baseRev: number,
  ): Promise<{ saved: boolean; rev: number; data: unknown }>;
  row(id: string): Promise<RawRow | null>;
}

/** What this device does about the account type before it syncs. */
export type Plan =
  | {
      sync: true;
      /** The key to open locked neotes with, if this device holds the current one. */
      held: HeldKey | null;
      /** Neotes are sent locked. */
      encrypt: boolean;
      switching: "to_private" | "to_open" | null;
      /** The account is open again, as a record sealed with this key says: forget the key. */
      forgetKey?: boolean;
      /** The account never chose a type. Ask once, without stopping sync. */
      offerChoice?: boolean;
    }
  | {
      sync: false;
      /**
       * choose: a new account picks a type before anything is uploaded. approve: a Private
       * Account on a device without its key. wait: another device is switching to Open. unsure:
       * this device holds a key, but nothing it can check says the account is open, so it sends
       * nothing rather than upload readable neotes.
       */
      need: "choose" | "approve" | "wait" | "unsure";
    };

export async function planFor(
  lock: LockRow | null,
  held: HeldKey | null,
  hasOnline: () => Promise<boolean>,
): Promise<Plan> {
  const kind = lock?.kind ?? "none";
  const current = held && lock?.key_id === held.keyId ? held : null;
  if (kind === "private" || kind === "to_private") {
    if (!current) return { sync: false, need: "approve" };
    return {
      sync: true,
      held: current,
      encrypt: true,
      switching: kind === "to_private" ? "to_private" : null,
    };
  }
  if (kind === "to_open") {
    if (!held) return { sync: false, need: "wait" };
    if (!current || (await readKind(current, lock!.sealed_kind)) !== "to_open")
      return { sync: false, need: "unsure" };
    return { sync: true, held: current, encrypt: false, switching: "to_open" };
  }
  if (held) {
    // Only a record this key sealed can say the account is open again.
    if (
      kind === "open" &&
      current &&
      (await readKind(current, lock!.sealed_kind)) === "open"
    )
      return {
        sync: true,
        held: current,
        encrypt: false,
        switching: null,
        forgetKey: true,
      };
    return { sync: false, need: "unsure" };
  }
  if (kind === "open")
    return { sync: true, held: null, encrypt: false, switching: null };
  // Never chosen. An account with nothing online yet chooses first; one that already synced
  // keeps syncing as before until the person decides.
  if (!(await hasOnline())) return { sync: false, need: "choose" };
  return {
    sync: true,
    held: null,
    encrypt: false,
    switching: null,
    offerChoice: true,
  };
}

/** A locked neote this device can't open. Never taken as deleted: sync stops instead. */
export class CantOpen extends Error {
  constructor(readonly noteId: string) {
    super("A neote online can't be opened on this device");
  }
}

async function readable(
  plan: { held: HeldKey | null },
  id: string,
  data: unknown,
): Promise<Note | null> {
  if (!isEnvelope(data)) return data as Note | null;
  if (!plan.held) throw new CantOpen(id);
  try {
    return await openNote(plan.held, id, data);
  } catch {
    throw new CantOpen(id);
  }
}

/** The server as sync.ts sees it: every neote readable. */
export function lockedRemote(
  raw: RawRemote,
  plan: { held: HeldKey | null; encrypt: boolean },
): Remote {
  return {
    async changesAfter(rev) {
      const rows = await raw.changesAfter(rev);
      const out: Row[] = [];
      for (const row of rows)
        out.push({
          id: row.id,
          rev: row.rev,
          data: await readable(plan, row.id, row.data),
        });
      return out;
    },
    async save(id, note, baseRev) {
      const data =
        note && plan.encrypt && plan.held
          ? await lockNote(plan.held, id, note)
          : note;
      const result = await raw.save(id, data, baseRev);
      return {
        saved: result.saved,
        rev: result.rev,
        data: await readable(plan, id, result.data),
      };
    },
  };
}

/** Whether a row is already in the form the switch is going to. */
const inForm = (data: unknown, to: "to_private" | "to_open", held: HeldKey) =>
  data === null ||
  (to === "to_private"
    ? isEnvelope(data) && data.keyId === held.keyId
    : !isEnvelope(data));

/**
 * Saves every neote online again in the new form, on top of its known version, then reads each
 * back to check it. Its updatedAt stays the same, so no device takes it for an edit. Stops and
 * continues later if the connection fails: what is done stays done. Returns true when nothing is
 * left in the old form.
 */
export async function convertAll(
  raw: RawRemote,
  held: HeldKey,
  to: "to_private" | "to_open",
  progress: (done: number, total: number) => void,
) {
  const rows = new Map<string, RawRow>();
  for (let cursor = 0; ;) {
    const page = await raw.changesAfter(cursor);
    if (!page.length) break;
    for (const row of page) rows.set(row.id, row);
    cursor = page.at(-1)!.rev;
  }
  const live = [...rows.values()].filter((row) => row.data !== null);
  let done = live.filter((row) => inForm(row.data, to, held)).length;
  progress(done, live.length);
  for (let row of live) {
    if (inForm(row.data, to, held)) continue;
    // Someone may save it meanwhile; then the newer copy is converted.
    for (let tries = 0; !inForm(row.data, to, held) && tries < 5; tries++) {
      const note = (await readable({ held }, row.id, row.data))!;
      const data =
        to === "to_private" ? await lockNote(held, row.id, note) : note;
      const result = await raw.save(row.id, data, row.rev);
      if (result.saved) {
        const back = await raw.row(row.id);
        if (
          !back ||
          !inForm(back.data, to, held) ||
          !same(await readable({ held }, row.id, back.data), note)
        )
          throw new Error("A neote did not come back the same after switching");
        row = back;
      } else {
        row = { id: row.id, rev: result.rev, data: result.data };
      }
    }
    if (!inForm(row.data, to, held))
      throw new Error("A neote kept changing while switching");
    progress(++done, live.length);
  }
  return true;
}
