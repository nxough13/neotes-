import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

export const modes = {
  widget: "Neotes rests on your desktop. Other windows cover it when you click them.",
  floating: "Neotes stays in front of your other windows, even while you use them.",
};

const SHOW_MS = 5000;

/** Says what just changed, because Neotes looks the same until another window is in the way. */
export function ModeHint({ floating, loaded }: { floating: boolean; loaded: boolean }) {
  const [shown, setShown] = useState(false);
  const last = useRef<boolean | null>(null);

  useEffect(() => {
    if (!loaded) return;
    const changed = last.current !== null && last.current !== floating;
    last.current = floating;
    if (changed) setShown(true);
  }, [floating, loaded]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown, floating]);

  return (
    <AnimatePresence>
      {shown && (
        <motion.p
          role="status"
          initial={{ y: -16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -16, opacity: 0 }}
          onClick={() => setShown(false)}
          className="absolute top-18 right-4 z-20 max-w-72 rounded-button border-2 border-ink bg-surface px-3 py-2 text-sm leading-snug shadow-button"
        >
          <b>{floating ? "Floating mode." : "Widget mode."}</b> {floating ? modes.floating : modes.widget}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
