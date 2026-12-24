import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";
import {
  endTour,
  goStep,
  skipWelcome,
  startTour,
  useGuide,
  type GuideContext,
} from "../lib/guide";

type Box = { top: number; left: number; width: number; height: number };

const PAD = 6;

/** The first visible element for a step, or null for a bubble in the middle. */
function findTarget(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    let all: HTMLElement[];
    try {
      all = [...document.querySelectorAll<HTMLElement>(selector)];
    } catch {
      continue;
    }
    const shown = all.find((one) => {
      const box = one.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && !one.closest("[inert]");
    });
    if (shown) return shown;
  }
  return null;
}

/** The welcome pop-up and the step-by-step guide: the screen dims, one control lights up. */
export function Guide({
  context,
  onStartMain,
}: {
  context: GuideContext;
  onStartMain: () => void;
}) {
  const { welcome, tour, step } = useGuide();
  const [box, setBox] = useState<Box | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [bubbleAt, setBubbleAt] = useState<{
    top: number;
    left: number;
  } | null>(null);
  const current = tour?.steps[step] ?? null;

  // Follow the control while it moves, scrolls or the window changes size.
  useEffect(() => {
    if (!current) return;
    let frame = 0;
    let scrolled = false;
    const follow = () => {
      const target = findTarget(current.target);
      if (target && !scrolled) {
        scrolled = true;
        target.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      const rect = target?.getBoundingClientRect();
      const next = rect
        ? {
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }
        : null;
      setBox((now) =>
        now &&
        next &&
        now.top === next.top &&
        now.left === next.left &&
        now.width === next.width &&
        now.height === next.height
          ? now
          : next,
      );
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [current]);

  // Put the bubble below the control, or above it when there is no room, inside the window.
  useLayoutEffect(() => {
    const own = bubble.current;
    if (!own) return;
    const width = own.offsetWidth;
    const height = own.offsetHeight;
    const margin = 12;
    if (!box) {
      setBubbleAt({
        top: (innerHeight - height) / 2,
        left: (innerWidth - width) / 2,
      });
      return;
    }
    const below = box.top + box.height + margin;
    const top =
      below + height <= innerHeight - margin
        ? below
        : Math.max(margin, box.top - margin - height);
    const left = Math.min(
      Math.max(margin, box.left + box.width / 2 - width / 2),
      innerWidth - width - margin,
    );
    setBubbleAt({ top, left });
  }, [box, step, tour]);

  useEffect(() => {
    if (!tour && !welcome) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") (welcome ? skipWelcome : endTour)();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tour, welcome]);

  if (welcome)
    return createPortal(
      <div className="fixed inset-0 z-[60] grid place-items-center p-6">
        <div
          aria-hidden
          className="absolute inset-0"
          style={{ background: "rgb(0 0 0 / 0.6)" }}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-welcome"
          className="relative w-full max-w-xs rounded-tile border-2 border-ink bg-surface p-5 text-ink"
        >
          <Sparkles
            size={26}
            strokeWidth={2.4}
            aria-hidden
            className="text-accent"
          />
          <h2
            id="guide-welcome"
            className="mt-2 font-display text-xl font-bold"
          >
            New to Neotes?
          </h2>
          <p className="mt-1 text-sm">
            Take a quick tour of the main buttons. It takes about a minute, and
            you can replay it any time from Settings.
          </p>
          <div className="mt-4 flex justify-end gap-2 font-bold">
            <button
              type="button"
              onClick={skipWelcome}
              className="h-10 rounded-button border-2 border-ink px-4"
            >
              Skip
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => {
                onStartMain();
                startTour("main");
              }}
              className="h-10 rounded-button border-2 border-ink bg-accent px-4 text-on-type"
            >
              Start
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );

  if (!tour || !current) return null;
  const last = step === tour.steps.length - 1;

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      {/* Clicks on the dim area do nothing, so the app cannot change under the guide. */}
      <div className="absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-button transition-all duration-200"
        style={
          box
            ? {
                ...box,
                boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.6)",
                outline: "3px solid var(--color-accent)",
              }
            : { inset: 0, background: "rgb(0 0 0 / 0.6)" }
        }
      />
      <div
        ref={bubble}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        aria-describedby="guide-text"
        style={{ top: bubbleAt?.top ?? -9999, left: bubbleAt?.left ?? -9999 }}
        className="absolute w-[min(20rem,calc(100vw-24px))] rounded-tile border-2 border-ink bg-surface p-4 text-ink shadow-button"
      >
        <p className="flex items-center text-xs font-bold opacity-70">
          <span>
            {tour.id === "main" ? "" : `${tour.name} · `}
            {step + 1}/{tour.steps.length}
          </span>
          <button type="button" onClick={endTour} className="ml-auto underline">
            Skip
          </button>
        </p>
        <h2 id="guide-title" className="mt-1 font-display text-lg font-bold">
          {current.title}
        </h2>
        <p id="guide-text" className="mt-1 text-sm">
          {current.text(context)}
        </p>
        <div className="mt-3 flex justify-end gap-2 text-sm font-bold">
          {step > 0 && (
            <button
              type="button"
              onClick={() => goStep(step - 1)}
              className="h-9 rounded-button border-2 border-ink px-3"
            >
              Back
            </button>
          )}
          <button
            type="button"
            autoFocus
            key={`${tour.id}-${step}`}
            onClick={() => (last ? endTour() : goStep(step + 1))}
            className="h-9 rounded-button border-2 border-ink bg-accent px-4 text-on-type"
          >
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
