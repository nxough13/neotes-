import { useEffect, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`absolute inset-0 z-10 flex items-end justify-center overflow-hidden ${open ? "" : "pointer-events-none"}`}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.55 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-on-type"
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", duration: 0.4, bounce: 0.2 }}
        // The extra space below stays hidden, and covers the gap when the sheet bounces up.
        className="relative -mb-10 max-h-full w-full max-w-lg overflow-y-auto rounded-t-panel border-[2.5px] border-ink bg-surface p-4 pb-14"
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
