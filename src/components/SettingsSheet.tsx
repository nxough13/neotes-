import { VERSION } from "../lib/update";
import { CaptureKeys } from "./CaptureKeys";
import { PhoneAlerts } from "./PhoneAlerts";
import { HomeWidgetSettings } from "./HomeWidgetSettings";
import { AiSettings } from "./AiSettings";
import { BackupSettings } from "./BackupSettings";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { modes } from "./ModeHint";
import type { Corner } from "../lib/panel";
import type { Look, Theme } from "../lib/theme";
import { setReminder, useReminder } from "../lib/unopened";
import { Sheet } from "./Sheet";
import { tours } from "../lib/guide";
import { SyncSettings } from "./SyncSettings";
import { desktop } from "../lib/platform";

const themes: Record<Theme, string> = {
  dark: "Dark",
  light: "Light",
  system: desktop ? "Follow Windows" : "Follow phone",
};

const corners: Record<Corner, string> = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
};

/** Shortcuts are only worth listing where there is a keyboard and mouse. */
const keyboard = desktop || window.matchMedia("(pointer: fine)").matches;

const shortcuts = [
  ["Ctrl+Alt+Q", "Show or hide Neotes, from anywhere"],
  ["Ctrl+Alt+W", "Widget or Floating, from anywhere"],
  ["Ctrl+N", "New neote"],
  ["Ctrl+K", "Search all neotes"],
  ["Ctrl+P", "Planner"],
  ["Ctrl+F", "Find in this neote"],
  ["Ctrl+E", "Expand or shrink"],
  ["Ctrl+Tab", "Next open neote"],
  ["Ctrl+W", "Close this neote's tab"],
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
  floating: boolean;
  onToggleFloating: () => void;
  corner: Corner;
  onDock: (corner: Corner) => void;
  onClose: () => void;
  onGuide: (tour: string) => void;
};

export function SettingsSheet({
  look,
  floating,
  onToggleFloating,
  corner,
  onDock,
  onClose,
  onGuide,
}: Props) {
  const [autostart, setAutostart] = useState<Autostart>({
    available: false,
    on: false,
  });

  const [widgetOn, setWidgetOn] = useState(false);
  useEffect(() => {
    if (desktop)
      invoke<boolean>("widget_on").then(setWidgetOn).catch(console.error);
  }, []);

  useEffect(() => {
    if (desktop)
      invoke<Autostart>("autostart_state")
        .then(setAutostart)
        .catch(console.error);
  }, []);

  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Choice
          name="Theme"
          options={themes}
          value={look.theme}
          onPick={look.setTheme}
        />

        {/* Window settings only mean something in the laptop app. */}
        {desktop && (
          <>
            <label className="block font-medium">
              See-through{" "}
              <span className="font-normal">({look.opacity}% solid)</span>
              <input
                type="range"
                min={40}
                max={100}
                step={5}
                value={look.opacity}
                onChange={(event) =>
                  look.setOpacity(Number(event.target.value))
                }
                className="mt-1 block w-full accent-accent"
              />
            </label>

            <label className="flex items-center gap-3 font-medium">
              <input
                type="checkbox"
                checked={look.customCursor}
                onChange={(event) => look.setCustomCursor(event.target.checked)}
                className="size-5 accent-accent"
              />
              Neotes mouse cursor
            </label>

            <div>
              <Choice
                name="Window"
                options={{ widget: "Widget", floating: "Floating" }}
                value={floating ? "floating" : "widget"}
                onPick={(mode) =>
                  (mode === "floating") !== floating && onToggleFloating()
                }
              />
              <p className="mt-1.5 text-sm">
                {floating ? modes.floating : modes.widget}
              </p>
            </div>

            <Choice
              name="Corner of the screen"
              options={corners}
              value={corner}
              onPick={onDock}
            />

            <label className="flex items-center gap-3 font-medium">
              <input
                type="checkbox"
                disabled={!autostart.available}
                checked={autostart.on}
                onChange={(event) =>
                  invoke<Autostart>("autostart_set", {
                    on: event.target.checked,
                  })
                    .then(setAutostart)
                    .catch(console.error)
                }
                className="size-5 accent-accent"
              />
              <span>
                Start with Windows
                {!autostart.available && (
                  <span className="block text-sm font-normal">
                    Only in the installed app
                  </span>
                )}
              </span>
            </label>

            <label className="flex items-center gap-3 font-medium">
              <input
                type="checkbox"
                checked={widgetOn}
                onChange={(event) => {
                  const on = event.target.checked;
                  setWidgetOn(on);
                  void invoke("widget_set_on", { on }).catch(console.error);
                }}
                className="size-5 accent-accent"
              />
              <span>
                Desktop widget
                <span className="block text-sm font-normal">
                  A small notebook page on your desktop with today, a word and
                  your classes. Drag it by the dots, click it to open Neotes.
                </span>
              </span>
            </label>
          </>
        )}

        <UnopenedSettings />

        <SyncSettings />

        <PhoneAlerts />
        <HomeWidgetSettings />
        <AiSettings />

        <BackupSettings />

        {desktop && <CaptureKeys />}

        {keyboard && (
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
        )}

        <section>
          <h3 className="mb-1 font-medium">Show guide</h3>
          <p className="mb-2 text-sm">
            Replay the main guide, or the short guide for one part.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onGuide("main")}
              className="rounded-button border-2 border-ink bg-accent px-3 py-1.5 text-sm font-bold text-on-type"
            >
              Main guide
            </button>
            <select
              aria-label="Short guide for one part"
              value=""
              onChange={(event) =>
                event.target.value && onGuide(event.target.value)
              }
              className="rounded-button border-2 border-ink bg-surface px-2 py-1.5 text-sm"
            >
              <option value="">Short guide for…</option>
              {tours
                .filter((tour) => tour.id !== "main")
                .map((tour) => (
                  <option key={tour.id} value={tour.id}>
                    {tour.name}
                  </option>
                ))}
            </select>
          </div>
          <p className="mt-1 text-xs opacity-70">
            A short guide points at buttons on its own page, so open that page
            first for the best view.
          </p>
        </section>

        <p className="text-sm opacity-70">Neotes {VERSION}</p>
      </div>
    </Sheet>
  );
}

function UnopenedSettings() {
  const reminder = useReminder();
  if (!reminder) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-medium">
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={reminder.on}
          onChange={(event) => void setReminder({ on: event.target.checked })}
          className="size-5 accent-accent"
        />
        Remind me about neotes not opened for
      </label>
      <label className="flex items-center gap-2">
        <input
          type="number"
          min={1}
          max={365}
          aria-label="Days"
          disabled={!reminder.on}
          defaultValue={reminder.days}
          onChange={(event) => {
            const days = event.target.valueAsNumber;
            // A new number should show its effect, even during a snooze.
            if (days >= 1)
              void setReminder({ days: Math.floor(days), snoozedUntil: 0 });
          }}
          className="h-9 w-18 rounded-button border-2 border-ink bg-surface px-2 disabled:opacity-50"
        />
        days
      </label>
    </div>
  );
}

type ChoiceProps<T extends string> = {
  name: string;
  options: Record<T, string>;
  value: T;
  onPick: (value: T) => void;
};

function Choice<T extends string>({
  name,
  options,
  value,
  onPick,
}: ChoiceProps<T>) {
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
