import { useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  backupName,
  makeBackup,
  planRestore,
  readBackup,
  restore,
  type Backup,
  type RestorePlan,
} from "../lib/backup";
import { AUTO_KEY } from "../lib/autoBackup";
import { desktop } from "../lib/platform";

const button =
  "rounded-button border-2 border-ink px-3 py-2 font-bold disabled:opacity-50";
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;
const when = (at: number) =>
  new Date(at).toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** Settings: save everything to one file, and bring it back from one. */
export function BackupSettings() {
  // The laptop and Android apps save and open files through their own pickers.
  const app = isTauri();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{
    backup: Backup & { skipped: number };
    plan: RestorePlan;
  } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const lastAuto = localStorage.getItem(AUTO_KEY);

  const backUp = async () => {
    setBusy(true);
    setMessage("");
    try {
      const text = JSON.stringify(await makeBackup());
      const name = backupName(new Date());
      if (app) {
        if (await invoke<boolean>("backup_save", { name, text }))
          setMessage("Backup saved.");
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([text], { type: "application/json" }),
        );
        link.download = `${name}.json`;
        link.click();
        URL.revokeObjectURL(link.href);
        setMessage("Backup saved to your Downloads.");
      }
    } catch (error) {
      console.error(error);
      setMessage("Could not save the backup.");
    }
    setBusy(false);
  };

  const look = async (text: string) => {
    try {
      const backup = readBackup(text);
      setFound({ backup, plan: await planRestore(backup) });
      setMessage("");
    } catch (error) {
      setFound(null);
      setMessage(
        error instanceof Error ? error.message : "Could not read that file.",
      );
    }
  };

  const pick = async () => {
    setMessage("");
    if (!app) return picker.current?.click();
    try {
      const text = await invoke<string | null>("backup_pick");
      if (text !== null) await look(text);
    } catch (error) {
      console.error(error);
      setMessage("Could not open that file.");
    }
  };

  const bringBack = async () => {
    if (!found) return;
    setBusy(true);
    try {
      await restore(found.plan);
      const { missing, differ, quickLines } = found.plan;
      const { skipped } = found.backup;
      const left = skipped
        ? ` ${plural(skipped, "damaged neote")} could not be restored.`
        : "";
      setMessage(
        (missing.length + differ.length + quickLines.length === 0
          ? skipped
            ? "Nothing was restored."
            : "Nothing was missing."
          : `Restored. ${plural(missing.length, "neote")} came back${differ.length ? `, and ${plural(differ.length, "older version")} ${differ.length === 1 ? "was" : "were"} added with "(from backup)" in the name` : ""}${quickLines.length ? `, and ${plural(quickLines.length, "line")} went back into Quick capture` : ""}.`) +
          left,
      );
      setFound(null);
    } catch (error) {
      console.error(error);
      setMessage("Could not restore. Nothing was changed.");
    }
    setBusy(false);
  };

  const plan = found?.plan;
  return (
    <section>
      <h3 className="mb-1 font-medium">Backup</h3>
      <p className="mb-2 text-sm">
        One file with all your neotes, including Quick capture, archived neotes
        and the Trash. Sync is not a backup: something deleted for good is gone
        everywhere. Anyone who opens the file can read your neotes, except
        passwords, which stay locked with their PIN. Keep it somewhere safe.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void backUp()}
          className={`${button} bg-todo text-on-type`}
        >
          Back up now
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void pick()}
          className={`${button} bg-surface`}
        >
          Restore from a file
        </button>
        <input
          ref={picker}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void file.text().then(look);
          }}
        />
      </div>

      {plan && found && (
        <div className="mt-3 rounded-button border-2 border-ink p-3 text-sm">
          <p className="font-bold">
            Backup from {when(found.backup.savedAt)}, with{" "}
            {plural(found.backup.notes.length, "neote")}
          </p>
          {found.backup.skipped > 0 && (
            <p className="mt-1">
              {plural(found.backup.skipped, "neote")} in this file cannot be
              restored, because{" "}
              {found.backup.skipped === 1 ? "it is" : "they are"} damaged or
              from a newer Neotes. Keep the file.
            </p>
          )}
          <ul className="my-2 list-disc pl-5">
            <li>
              {plural(plan.missing.length, "neote")} not on this device will
              come back.
            </li>
            {plan.differ.length > 0 && (
              <li>
                {plural(plan.differ.length, "neote")} changed since then. Yours
                stay as they are, and the backup's versions are added with
                "(from backup)" in the name.
              </li>
            )}
            {plan.quickLines.length > 0 && (
              <li>
                {plural(plan.quickLines.length, "line")} will go back into Quick
                capture.
              </li>
            )}
            <li>
              {plural(plan.same, "neote")} {plan.same === 1 ? "is" : "are"}{" "}
              already here as {plan.same === 1 ? "it was" : "they were"}.
            </li>
          </ul>
          <p className="mb-2">Nothing on this device is changed or deleted.</p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void bringBack()}
              className={`${button} bg-todo text-on-type`}
            >
              Restore
            </button>
            <button
              type="button"
              onClick={() => setFound(null)}
              className={`${button} bg-surface`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="mt-2 text-sm font-bold">
          {message}
        </p>
      )}

      {desktop && (
        <p className="mt-2 text-sm">
          Neotes also makes a backup every day in Documents\Neotes backups and
          keeps the last 7.
          {lastAuto && ` The last one was on ${lastAuto}.`}{" "}
          <button
            type="button"
            onClick={() =>
              void invoke("backup_open_folder").catch(console.error)
            }
            className="underline"
          >
            Open the folder
          </button>
        </p>
      )}
    </section>
  );
}
