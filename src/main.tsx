import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "motion/react";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "./index.css";
import App from "./App";
import { CrashScreen } from "./components/CrashScreen";
import { rescueUnsaved, saveOnLeave } from "./lib/autosave";
import { startCloud } from "./lib/cloud";
import { removeExpired } from "./lib/db";
import { isTauri } from "@tauri-apps/api/core";

saveOnLeave();
await rescueUnsaved().catch(console.error);
await removeExpired().catch(console.error);
startCloud();
// In a browser (the phone app), Neotes fills the screen and keeps working offline.
if (!isTauri()) {
  document.documentElement.classList.add("web");
  void import("virtual:pwa-register").then(({ registerSW }) =>
    registerSW({ immediate: true }),
  );
}
// Asks Windows' web view not to clear the notes when the disk is nearly full.
void navigator.storage?.persist?.();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <CrashScreen>
        <App />
      </CrashScreen>
    </MotionConfig>
  </React.StrictMode>,
);
