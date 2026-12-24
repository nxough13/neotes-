import { invoke } from "@tauri-apps/api/core";

/** Mirrors WidgetStatus in src-tauri/src/mobile.rs. Android app only. */
export type HomeWidgetStatus = { placed: boolean; canAdd: boolean };

export const homeWidgetStatus = () => invoke<HomeWidgetStatus>("widget_status");

/** Shows Android's own "Add to home screen" popup. False when this phone's launcher has none. */
export const addHomeWidget = () => invoke<boolean>("widget_add");

export const HOW_TO_ADD =
  "Touch and hold an empty spot on your home screen, tap Widgets, find Neotes, then drag it where you like.";
