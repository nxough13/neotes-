import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { desktop } from "./platform";

/** Where the panel docks. Mirrors Corner in src-tauri/src/placement.rs. */
export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** Mirrors PanelState in src-tauri/src/panel.rs. */
export type PanelState = {
  floating: boolean;
  expanded: boolean;
  corner: Corner;
  blockedHotkeys: string[];
};

const initial: PanelState = {
  floating: false,
  expanded: false,
  corner: "bottom-right",
  blockedHotkeys: [],
};

/**
 * The desktop window's state and actions. The window is owned by Rust; in a plain
 * browser (`npm run dev`) only the buttons' looks change.
 */
export function usePanel() {
  const [state, setState] = useState(initial);
  const [loaded, setLoaded] = useState(!desktop);

  useEffect(() => {
    if (!desktop) return;
    const refresh = () =>
      invoke<PanelState>("panel_state").then((state) => {
        setState(state);
        setLoaded(true);
      });
    // Listen first, then read, so a change in between is not missed.
    const listening = listen<PanelState>("panel-state", (event) =>
      setState(event.payload),
    );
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
    if (desktop) invoke(command, args).catch(console.error);
    else setState(inBrowser);
  };

  return {
    ...state,
    /** False until the real state has arrived from Rust. */
    loaded,
    toggleFloating: () =>
      run("panel_toggle_floating", (s) => ({ ...s, floating: !s.floating })),
    setExpanded: (expanded: boolean) =>
      run("panel_set_expanded", (s) => ({ ...s, expanded }), { expanded }),
    dock: (corner: Corner) =>
      run("panel_dock", (s) => ({ ...s, corner }), { corner }),
    hide: () => run("panel_hide", (s) => s),
  };
}
