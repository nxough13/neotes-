import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { Corner } from "../lib/panel";
import type { Look, Theme } from "../lib/theme";
import { Sheet } from "./Sheet";
import { SyncSettings } from "./SyncSettings";

const themes: Record<Theme, string> = { dark: "Dark", light: "Light", system: "Follow Windows" };

const corners: Record<Corner, string> = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
};

const shortcuts = [
  ["Ctrl+Alt+Q", "Show or hide Neotes, from anywhere"],
  ["Ctrl+Alt+W", "Widget or Floating, from anywhere"],
  ["Ctrl+N", "New note"],
  ["Ctrl+K", "Search all notes"],
  ["Ctrl+F", "Find in this note"],
  ["Ctrl+E", "Expand or shrink"],
  ["Ctrl+Tab", "Next open note"],
  ["Ctrl+W", "Close this note's tab"],
  ["Ctrl+Shift+C", "Copy the prompt"],
  ["Ctrl+Z", "Undo typing"],
  ["Ctrl+B, I, U", "Bold, italic, underline"],
  ["Tab", "Next section, or a sub-task"],
  ["Alt+Up, Alt+Down", "Move a checklist item"],
  ["Ctrl+,", "Settings"],
];

/** Mirrors AutostartState in src-tauri/src/tray.rs. */
type Autostart = { available: boolean; on: boolean };

type Props = {
  look: Look;
  corner: Corner;
  onDock: (corner: Corner) => void;
  onClose: () => void;
};

export function SettingsSheet({ look, corner, onDock, onClose }: Props) {
  const [autostart, setAutostart] = useState<Autostart>({ available: false, on: false });

  useEffect(() => {
    if (isTauri()) invoke<Autostart>("autostart_state").then(setAutostart).catch(console.error);
  }, []);

  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Choice name="Theme" options={themes} value={look.theme} onPick={look.setTheme} />

        <label className="block font-medium">
          See-through <span className="font-normal">({look.opacity}% solid)</span>
          <input
            type="range"
            min={40}
            max={100}
            step={5}
            value={look.opacity}
            onChange={(event) => look.setOpacity(Number(event.target.value))}
            className="mt-1 block w-full accent-accent"
          />
        </label>

        <Choice name="Corner of the screen" options={corners} value={corner} onPick={onDock} />

        <label className="flex items-center gap-3 font-medium">
          <input
            type="checkbox"
            disabled={!autostart.available}
            checked={autostart.on}
            onChange={(event) =>
              invoke<Autostart>("autostart_set", { on: event.target.checked })
                .then(setAutostart)
                .catch(console.error)
            }
            className="size-5 accent-accent"
          />
          <span>
            Start with Windows
            {!autostart.available && (
              <span className="block text-sm font-normal">Only in the installed app</span>
            )}
          </span>
        </label>

        <SyncSettings />

        <section>
          <h3 className="mb-1 font-medium">Keyboard shortcuts</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {shortcuts.map(([keys, action]) => (
              <div key={keys} className="contents">
                <dt className="font-bold">{keys}</dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Sheet>
  );
}

type ChoiceProps<T extends string> = {
  name: string;
  options: Record<T, string>;
  value: T;
  onPick: (value: T) => void;
};

function Choice<T extends string>({ name, options, value, onPick }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={name}>
      <p className="mb-1.5 font-medium">{name}</p>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as T[]).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onPick(option)}
            className={`h-9 rounded-full border-2 border-ink px-3 text-sm font-medium ${
              option === value ? "bg-ink text-surface" : "bg-surface"
            }`}
          >
            {options[option]}
          </button>
        ))}
      </div>
    </div>
  );
}
