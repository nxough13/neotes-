import { useEffect, useState } from "react";
import {
  addHomeWidget,
  homeWidgetStatus,
  HOW_TO_ADD,
  type HomeWidgetStatus,
} from "../lib/homeWidget";
import { android } from "../lib/platform";

/** Settings, Android app only: put the Neotes widget on the home screen. */
export function HomeWidgetSettings() {
  const [status, setStatus] = useState<HomeWidgetStatus | null>(null);
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    if (android) homeWidgetStatus().then(setStatus).catch(console.error);
  }, []);
  if (!android || !status) return null;
  return (
    <section>
      <h3 className="mb-1 font-medium">Home screen widget</h3>
      <p className="mb-2 text-sm">
        {status.placed
          ? "Neotes is on your home screen. You can add another one too."
          : "Today, Words, Classes and To do on your wallpaper, with ticking."}
      </p>
      <button
        type="button"
        onClick={() =>
          void addHomeWidget()
            .then((asked) => setSteps(!asked))
            .catch(() => setSteps(true))
        }
        className="rounded-button border-2 border-ink bg-todo px-3 py-2 font-bold text-on-type"
      >
        Add widget
      </button>
      {steps && <p className="mt-1.5 text-sm">{HOW_TO_ADD}</p>}
    </section>
  );
}
