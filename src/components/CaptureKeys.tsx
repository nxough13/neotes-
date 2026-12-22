import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type KeysState = { keys: string; working: boolean };

/** Key combinations offered for the quick capture box. */
const choices = [
  "Ctrl+Alt+J",
  "Ctrl+Alt+N",
  "Ctrl+Alt+K",
  "Ctrl+Alt+Space",
  "Ctrl+Shift+Space",
  "Ctrl+Alt+Enter",
];

/** Settings: which keys open the quick capture box, and whether they work. Laptop app only. */
export function CaptureKeys() {
  const [state, setState] = useState<KeysState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    invoke<KeysState>("capture_keys").then(setState).catch(console.error);
  }, []);

  if (!state) return null;

  const pick = async (keys: string) => {
    setProblem(null);
    try {
      setState(await invoke<KeysState>("capture_set_keys", { keys }));
    } catch (error) {
      setProblem(String(error));
    }
  };

  return (
    <section>
      <h3 className="mb-1 font-medium">Quick capture</h3>
      <p className="mb-2 text-sm">
        Opens a small box over any app to jot something down, or type ?word to
        look it up.
      </p>
      <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
        Keys
        <select
          value={state.keys}
          onChange={(event) => void pick(event.target.value)}
          className="h-9 rounded-button border-2 border-ink bg-surface px-2 font-bold"
        >
          {[...new Set([state.keys, ...choices])].map((keys) => (
            <option key={keys} value={keys}>
              {keys}
            </option>
          ))}
        </select>
      </label>
      {(problem || !state.working) && (
        <p role="alert" className="mt-1.5 text-sm font-bold">
          {problem ??
            `Another app is already using ${state.keys}. Pick other keys.`}
        </p>
      )}
    </section>
  );
}
