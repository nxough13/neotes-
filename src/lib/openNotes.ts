import { useEffect, useState } from "react";
import { saveNow } from "./autosave";
import { discardIfUntouched, type Note } from "./db";

type OpenNotes = { tabs: string[]; active: string | null };

const KEY = "neotes-open";

function load(): OpenNotes {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "") as OpenNotes;
    if (Array.isArray(saved.tabs)) return saved;
  } catch {
    // Nothing saved yet.
  }
  return { tabs: [], active: null };
}

/** Which notes have a tab, and which one is showing. Remembered between runs. */
export function useOpenNotes(notes: Note[]) {
  const [open, setOpen] = useState(load);

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(open)), [open]);

  // Notes in the Trash, or gone, have no tab.
  const tabs = open.tabs.flatMap(
    (id) => notes.find((n) => n.id === id && !n.deletedAt) ?? [],
  );
  const active = tabs.find((note) => note.id === open.active) ?? null;

  const leave = async (id: string | null) => {
    await saveNow();
    if (id) await discardIfUntouched(id);
  };

  return {
    tabs,
    active,
    openNote(id: string) {
      if (id === open.active) return;
      void leave(open.active);
      setOpen(({ tabs }) => ({
        tabs: tabs.includes(id) ? tabs : [...tabs, id],
        active: id,
      }));
    },
    goHome() {
      void leave(open.active);
      setOpen(({ tabs }) => ({ tabs, active: null }));
    },
    /** Saves what is being typed, then closes every tab and shows the neotes. */
    closeAll() {
      const ids = open.tabs;
      void (async () => {
        await saveNow();
        for (const id of ids) await discardIfUntouched(id);
      })();
      setOpen({ tabs: [], active: null });
    },
    closeTab(id: string) {
      void leave(id);
      setOpen(({ tabs, active }) => {
        const left = tabs.filter((tab) => tab !== id);
        const neighbour =
          left[Math.min(tabs.indexOf(id), left.length - 1)] ?? null;
        return { tabs: left, active: active === id ? neighbour : active };
      });
    },
  };
}
