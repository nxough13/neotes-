import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "motion/react";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "./index.css";
import App from "./App";
import { CrashScreen } from "./components/CrashScreen";
import { QuickCapture } from "./components/QuickCapture";
import { DesktopWidget } from "./components/DesktopWidget";
import { AdminPage } from "./components/AdminPage";
import { rescueUnsaved, saveOnLeave } from "./lib/autosave";
import { startAutoBackup } from "./lib/autoBackup";
import { startCloud } from "./lib/cloud";
import { watchForUpdates } from "./lib/update";
import { removeExpired } from "./lib/db";
import { isTauri } from "@tauri-apps/api/core";
import { android, desktop } from "./lib/platform";
import { startAndroidAlerts } from "./lib/androidAlerts";
import { startAndroidWidget } from "./lib/androidWidget";

/** The quick capture box (Ctrl+Alt+Space) is its own small window of the laptop app. */
const capture = new URLSearchParams(window.location.search).has("capture");
/** The notebook page on the desktop is another small window. */
const widget = new URLSearchParams(window.location.search).has("widget");
/** The admin dashboard, only in the web app. The server decides who may use it. */
const adminPage =
  !isTauri() && window.location.pathname.replace(/\/$/, "") === "/admin";

saveOnLeave();
await rescueUnsaved().catch(console.error);
if (!capture && !widget) {
  await removeExpired().catch(console.error);
  // Only the main window syncs: it notices what the box saves.
  startCloud();
  startAutoBackup();
  if (android) {
    startAndroidAlerts();
    startAndroidWidget();
  }
}
// In a browser (the phone app), Neotes fills the screen and keeps working offline.
if (!desktop) document.documentElement.classList.add("web");
// Only the web app updates itself; the Android app is updated by installing a new one.
if (!isTauri()) void watchForUpdates();
// Asks Windows' web view not to clear the notes when the disk is nearly full.
void navigator.storage?.persist?.();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <CrashScreen>
        {capture ? (
          <QuickCapture />
        ) : widget ? (
          <DesktopWidget />
        ) : adminPage ? (
          <AdminPage />
        ) : (
          <App />
        )}
      </CrashScreen>
    </MotionConfig>
  </React.StrictMode>,
);
