import { setOwnKey } from "./ai";
import { forgetSentAlerts } from "./push";

/** Small things kept outside the database that say something about the person's neotes. */
const KEYS = [
  "neotes-signing-in",
  "neotes-signing-in-name",
  "neotes-last-synced",
  "neotes-class-alerts",
  "neotes-reminders-sent",
  "neotes-synced-counts",
];
/** How each flashcard went, by its term. See study.ts. */
const STUDY = "neotes-study-";

/** After signing out with "Remove": the rest of what the person leaves on this device. */
export function clearLeftovers() {
  setOwnKey(null);
  forgetSentAlerts();
  for (const key of Object.keys(localStorage))
    if (KEYS.includes(key) || key.startsWith(STUDY))
      localStorage.removeItem(key);
}
