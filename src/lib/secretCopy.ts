import { invoke } from "@tauri-apps/api/core";
import { copyText } from "./clipboard";
import { desktop } from "./platform";

/** Mirrors CLEAR_AFTER in src-tauri/src/clipboard.rs. */
export const CLEAR_AFTER_SECONDS = 30;

/** Copies a password. Windows forgets it after 30 seconds, and keeps it out of its history. */
export async function copySecret(text: string) {
  if (desktop) return invoke("copy_secret", { text });
  await copyText(text);
  setTimeout(
    () => void navigator.clipboard.writeText("").catch(() => {}),
    CLEAR_AFTER_SECONDS * 1000,
  );
}
