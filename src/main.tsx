import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "motion/react";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "./index.css";
import App from "./App";
import { rescueUnsaved, saveOnLeave } from "./lib/autosave";
import { removeExpired } from "./lib/db";

saveOnLeave();
await rescueUnsaved().catch(console.error);
void removeExpired().catch(console.error);
// Asks Windows' web view not to clear the notes when the disk is nearly full.
void navigator.storage?.persist?.();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </React.StrictMode>,
);
