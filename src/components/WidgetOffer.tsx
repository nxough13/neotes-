import { useEffect, useState } from "react";
import { mainGuideDone, useGuide } from "../lib/guide";
import { addHomeWidget, homeWidgetStatus, HOW_TO_ADD } from "../lib/homeWidget";
import { android } from "../lib/platform";
import { ConfirmPopup } from "./ConfirmPopup";

const OFFERED = "neotes-widget-offered";

/**
 * Android app only: once, after the main guide is finished or skipped, offers to put the
 * Neotes widget on the home screen. Not shown when it is already there.
 */
export function WidgetOffer() {
  const guide = useGuide();
  const [show, setShow] = useState<"ask" | "steps" | null>(null);
  const busy = guide.welcome || guide.tour !== null;

  useEffect(() => {
    if (!android || busy || show || localStorage.getItem(OFFERED)) return;
    if (!mainGuideDone()) return;
    let stop = false;
    // A moment after the guide ends, so the two do not run into each other.
    const timer = setTimeout(() => {
      void homeWidgetStatus()
        .then((status) => {
          if (stop) return;
          if (status.placed) localStorage.setItem(OFFERED, "1");
          else setShow("ask");
        })
        .catch(console.error);
    }, 800);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [busy, show]);

  if (!show) return null;
  const done = () => {
    localStorage.setItem(OFFERED, "1");
    setShow(null);
  };
  if (show === "steps")
    return (
      <ConfirmPopup
        title="Add Neotes to your home screen"
        text={HOW_TO_ADD}
        confirm="Got it"
        cancel="Close"
        onConfirm={done}
        onCancel={done}
      />
    );
  return (
    <ConfirmPopup
      title="Add Neotes to your home screen?"
      text="See today's to-dos, the word of the day, your classes and your to-dos right on your wallpaper, and tick things off there. Tap it to open Neotes."
      confirm="Add"
      cancel="Not now"
      onConfirm={() =>
        void addHomeWidget()
          .then((asked) => (asked ? done() : setShow("steps")))
          .catch(() => setShow("steps"))
      }
      onCancel={done}
    />
  );
}
