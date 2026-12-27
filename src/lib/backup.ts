import { invoke, isTauri } from "@tauri-apps/api/core";
import { appendCapture } from "./capture";
import { linesOf } from "./captureTo";
import { db, QUICK_ID, type Note, type Vault } from "./db";
import { repaired } from "./readable";
import { same } from "./same";

/**
 * A backup: every neote on this device at one moment, including Quick capture, archived neotes
 * and the Trash. Password neotes stay locked as they are, and the device PIN's key comes along
 * still locked with the PIN, so they open only with their PIN.
 */
export type Backup = {
  app: "neotes";
  format: 1;
  version: string;
  savedAt: number;
  notes: Note[];
  vault: Vault | null;
};

export async function makeBackup(now = Date.now()): Promise<Backup> {
  return {
    app: "neotes",
    format: 1,
    version: __APP_VERSION__,
    savedAt: now,
    notes: await db.notes.toArray(),
    vault: (await db.vault.get("vault")) ?? null,
  };
}

/**
 * Saves a backup file: the laptop and phone apps ask where, the web app puts it in Downloads.
 * Returns a line to show, or null when the person cancelled.
 */
export async function saveBackupFile(): Promise<string | null> {
  const text = JSON.stringify(await makeBackup());
  const name = backupName(new Date());
  if (isTauri())
    return (await invoke<boolean>("backup_save", { name, text }))
      ? "Backup saved."
      : null;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = `${name}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  return "Backup saved to your Downloads.";
}

const pad = (number: number) => String(number).padStart(2, "0");
/** "Neotes backup 2026-12-23 0910.json", in local time, so they sort by date. */
export function backupName(at: Date) {
  return `Neotes backup ${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}${pad(at.getMinutes())}`;
}

/** Throws with a message for the person when the file is not a Neotes backup. */
export function readBackup(text: string): Backup & { skipped: number } {
  let data: Partial<Backup>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file is not a Neotes backup.");
  }
  if (data?.app !== "neotes" || !Array.isArray(data.notes))
    throw new Error("This file is not a Neotes backup.");
  if (data.format !== 1)
    throw new Error("This backup is from a newer Neotes. Update Neotes first.");
  // Neotes this version cannot show are left out and counted, so the person can be told.
  const notes = data.notes.flatMap((note) => repaired(note) ?? []);
  return {
    ...(data as Backup),
    notes,
    skipped: data.notes.length - notes.length,
  };
}

const sameNeote = (a: Note, b: Note) =>
  a.type === b.type && a.title === b.title && same(a.content, b.content);

export type RestorePlan = {
  /** Not on this device: they come back as they were. */
  missing: Note[];
  /** On this device but different: the backup's version comes back as a separate neote. */
  differ: Note[];
  /** Already here as in the backup. */
  same: number;
  /** Quick capture lines this device does not have. */
  quickLines: string[];
  /** The device PIN's key, when this device has none and the backup has device-only passwords. */
  vault: Vault | null;
};

export async function planRestore(backup: Backup): Promise<RestorePlan> {
  const here = new Map(
    (await db.notes.toArray()).map((note) => [note.id, note]),
  );
  const plan: RestorePlan = {
    missing: [],
    differ: [],
    same: 0,
    quickLines: [],
    vault: null,
  };
  for (const note of backup.notes) {
    const mine = here.get(note.id);
    if (note.id === QUICK_ID) {
      const have = new Set(linesOf(mine?.content ?? null));
      plan.quickLines = linesOf(note.content).filter((line) => !have.has(line));
      if (plan.quickLines.length === 0) plan.same++;
    } else if (!mine) plan.missing.push(note);
    else if (sameNeote(mine, note)) plan.same++;
    else plan.differ.push(note);
  }
  if (
    backup.vault &&
    !(await db.vault.get("vault")) &&
    backup.notes.some((note) => note.type === "password" && note.deviceOnly)
  )
    plan.vault = backup.vault;
  return plan;
}

const THIRTY_DAYS = 30 * 86_400_000;

/** Brings the plan in. Nothing on this device is changed or removed, except Quick capture gaining lines. */
export async function restore(plan: RestorePlan, now = Date.now()) {
  // Saved as changes made now, so sync sends them, even ones deleted for good everywhere before.
  const fresh = (note: Note): Note => ({
    ...note,
    updatedAt: Math.max(now, note.createdAt + 1),
    // Back in the Trash for another 30 days, not cleared away at the next start.
    deletedAt: note.deletedAt
      ? Math.max(note.deletedAt, now - THIRTY_DAYS + 86_400_000)
      : null,
  });
  await db.transaction("rw", db.notes, db.vault, async () => {
    for (const note of plan.missing) await db.notes.add(fresh(note));
    for (const note of plan.differ)
      await db.notes.add({
        ...fresh(note),
        id: crypto.randomUUID(),
        title: `${note.title || "Untitled"} (from backup)`,
        conflictOf: null,
        pinned: false,
      });
    if (plan.quickLines.length) {
      const page = await db.notes.get(QUICK_ID);
      let content = page?.content ?? null;
      for (const line of plan.quickLines)
        content = appendCapture(content, line, false);
      if (page)
        await db.notes.put({
          ...page,
          content,
          updatedAt: Math.max(now, page.updatedAt + 1),
        });
      else
        await db.notes.add({
          id: QUICK_ID,
          type: "note",
          title: "Quick capture",
          content,
          color: null,
          pinned: false,
          tags: [],
          createdAt: now - 1,
          updatedAt: now,
          deletedAt: null,
        });
    }
    if (plan.vault) await db.vault.put(plan.vault);
  });
}
