import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** Mirrors PanelState in src-tauri/src/panel.rs. */
export type PanelState = {
  floating: boolean;
  expanded: boolean;
  blockedHotkeys: string[];
};

const initial: PanelState = { floating: false, expanded: false, blockedHotkeys: [] };

/**
 * The desktop window's state and actions. The window is owned by Rust; in a plain
 * browser (`npm run dev`) only the buttons' looks change.
 */
export function usePanel() {
  const [state, setState] = useState(initial);

  useEffect(() => {
    if (!isTauri()) return;
    const refresh = () => invoke<PanelState>("panel_state").then(setState);
    // Listen first, then read, so a change in between is not missed.
    const listening = listen<PanelState>("panel-state", (event) => setState(event.payload));
    listening.then(refresh).catch(console.error);
    return () => {
      listening.then((stop) => stop()).catch(console.error);
    };
  }, []);

  const run = (
    command: string,
    inBrowser: (state: PanelState) => PanelState,
    args?: Record<string, unknown>,
  ) => {
    if (isTauri()) invoke(command, args).catch(console.error);
    else setState(inBrowser);
  };

  return {
    ...state,
    toggleFloating: () => run("panel_toggle_floating", (s) => ({ ...s, floating: !s.floating })),
    setExpanded: (expanded: boolean) =>
      run("panel_set_expanded", (s) => ({ ...s, expanded }), { expanded }),
    hide: () => run("panel_hide", (s) => s),
  };
}
