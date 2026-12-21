import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { motion, useIsPresent, useReducedMotion } from "motion/react";
import { IconButton } from "./IconButton";

type Props = {
  title: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
};

/** A panel that slides up over its positioned parent. Wrap it in AnimatePresence. */
export function Sheet({ title, onClose, onBack, children }: Props) {
  // While it slides away, clicks go to what is underneath.
  const open = useIsPresent();
  const reduced = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);

  // Nothing here may scroll (overflow-clip), or the browser jumps to a focused button while the
  // sheet is still below the window, and the slide stutters.
  useEffect(() => {
    if (!panel.current!.contains(document.activeElement)) panel.current!.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`absolute inset-0 z-10 flex items-end justify-center overflow-clip ${open ? "" : "pointer-events-none"}`}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.55 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-on-type"
      />
      <motion.div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // Whole transforms run on the graphics card. Motion's `y` runs in JavaScript, which stutters.
        initial={{ transform: "translateY(100%)" }}
        animate={{ transform: "translateY(0%)" }}
        exit={{ transform: "translateY(100%)" }}
        transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.35, bounce: 0.15 }}
        // The extra space below stays hidden, and covers the gap when the sheet bounces up.
        className="relative -mb-10 max-h-full w-full max-w-lg overflow-y-auto rounded-t-panel border-[2.5px] border-ink bg-surface p-4 pb-14 outline-none will-change-transform"
      >
        <div className="mb-3 flex items-center gap-3">
          {onBack && <IconButton icon={ArrowLeft} label="Back" onClick={onBack} />}
          <h2 className="mr-auto font-display text-lg font-bold">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} />
        </div>
        {children}
      </motion.div>
    </div>
  );
}
