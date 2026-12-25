import { invoke } from "@tauri-apps/api/core";
import { makeBackup } from "./backup";
import { dayKey } from "./dates";
import { desktop } from "./platform";

/** The day of the last automatic backup, like 2026-12-23. */
export const AUTO_KEY = "neotes-auto-backup";
const CHECK_EVERY_MS = 60 * 60_000;

/** How many daily backups are on this computer. */
export const autoBackupCount = async () =>
  desktop ? await invoke<number>("backup_auto_count") : 0;

/** Deletes the daily backups. Ones the person saved stay. */
export const deleteAutoBackups = () => invoke("backup_auto_delete");

/** Laptop app only: once a day, a backup in Documents\Neotes backups. Call once, when Neotes starts. */
export function startAutoBackup() {
  if (!desktop) return;
  const check = async () => {
    const day = dayKey(new Date());
    if (localStorage.getItem(AUTO_KEY) === day) return;
    try {
      await invoke("backup_auto", {
        day,
        text: JSON.stringify(await makeBackup()),
      });
      localStorage.setItem(AUTO_KEY, day);
    } catch (error) {
      console.error("Could not make the daily backup", error);
    }
  };
  // Not right at start, so opening Neotes stays quick.
  setTimeout(() => void check(), 60_000);
  setInterval(() => void check(), CHECK_EVERY_MS);
}
