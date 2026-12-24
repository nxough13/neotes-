import { useEffect, useSyncExternalStore } from "react";
import type { NoteType } from "./noteTypes";

/** What a step can know about where it is shown. */
export type GuideContext = {
  laptop: boolean;
  signedIn: boolean;
  aiOn: boolean;
};

export type Step = {
  /** Where to point, tried in order: CSS selectors. None found means a bubble in the middle. */
  target: string[];
  title: string;
  text: (context: GuideContext) => string;
};

export type Tour = { id: string; name: string; steps: Step[] };

const say = (text: string) => () => text;

const main: Tour = {
  id: "main",
  name: "Main guide",
  steps: [
    {
      target: ['[aria-label="New neote"]'],
      title: "Make a neote",
      text: (c) =>
        `Pick what kind: Note, To-do, Grocery, Reviewer, Words, Passwords, Websites, Schedule and more. You can also start from a template, or one you saved yourself.${c.laptop ? " Ctrl+N works too." : ""}`,
    },
    {
      target: ['[data-guide="tiles"]', 'section[aria-label="Neotes"]'],
      title: "Your neotes",
      text: say(
        "Tap a tile to open it. Each open neote gets a tab at the top, so you can switch between them. Hold a tile to drag it.",
      ),
    },
    {
      target: [
        'section[aria-label="Neotes"] [role="group"][aria-label="Show"]',
      ],
      title: "Show one kind",
      text: say(
        "Slide this row to show only To-dos, Reviewers, Pinned neotes and so on. Use the arrows if the row is longer than the screen.",
      ),
    },
    {
      target: ['header [aria-label^="Search all neotes"]'],
      title: "Search",
      text: (c) =>
        `Find anything you wrote, in titles and inside your neotes. Type #tag to find tags.${c.laptop ? " Ctrl+K opens it." : ""}`,
    },
    {
      target: ['[data-guide="today"]'],
      title: "Today",
      text: say(
        "What is due today, and your next class. Tap it to open the Planner.",
      ),
    },
    {
      target: ['header [aria-label="Quick capture"]'],
      title: "Quick capture",
      text: (c) =>
        `Jot a thought fast and sort it into a neote later.${c.laptop ? " Ctrl+Alt+J jots here from anywhere, even when Neotes is hidden." : ""}`,
    },
    {
      target: ['header [aria-label^="Planner"]'],
      title: "Planner",
      text: (c) =>
        `Your to-dos, classes and exams by day, week or month.${c.laptop ? " Ctrl+P opens it." : ""}`,
    },
    {
      target: ['[aria-label="Trash"]'],
      title: "Trash and Archive",
      text: say(
        "Drag a tile onto this bin to move it to the Trash. Pick Trash or Archived in the row above to restore a neote. The Trash keeps neotes for 30 days.",
      ),
    },
    {
      target: [
        'footer [aria-label^="Signed in"]',
        'footer [aria-label="Settings"]',
      ],
      title: "Sync",
      text: (c) =>
        c.signedIn
          ? "You are signed in. Tap here to see when it last synced, or to Sync now."
          : "Sign in from Settings to keep your neotes on your laptop and your phone.",
    },
    {
      target: ['footer [aria-label="Settings"]'],
      title: "Settings",
      text: (c) =>
        `Theme, notifications, AI help, backups and this guide.${c.laptop ? " Ctrl+Alt+Q shows or hides Neotes from anywhere." : ""}`,
    },
  ],
};

const minis: Tour[] = [
  {
    id: "neote",
    name: "Inside a neote",
    steps: [
      {
        target: ['[aria-label="AI help"]'],
        title: "AI help",
        text: (c) =>
          c.aiOn
            ? "Fix grammar, tidy up, or make flashcards on a Reviewer. You always see the changes first."
            : "Turn on AI help in Settings to fix grammar and tidy up your neotes.",
      },
      {
        target: ['[aria-label^="Copy"]'],
        title: "Copy",
        text: say("Copies the whole neote, ready to paste anywhere."),
      },
      {
        target: ['[aria-label$="formatting"]'],
        title: "Formatting",
        text: say("Bold, headings, lists, colors and more."),
      },
      {
        target: ['[aria-label="More"]'],
        title: "More",
        text: say(
          "Save it as a template, see older versions, archive it and more.",
        ),
      },
    ],
  },
  {
    id: "todo",
    name: "To-do and Grocery",
    steps: [
      {
        target: ['[aria-label="Plan a time or reminder"]', ".ProseMirror"],
        title: "Tick and plan",
        text: say(
          "Tap a box to tick it off. Tap the clock next to an item to give it a time or a reminder; it shows up in the Planner.",
        ),
      },
    ],
  },
  {
    id: "reviewer",
    name: "Reviewer",
    steps: [
      {
        target: ['button[aria-pressed][title*="ighlight"]', ".ProseMirror"],
        title: "Highlighter",
        text: say(
          "Turn on the Highlighter, then mark a word and then its meaning. Each pair becomes a flashcard.",
        ),
      },
      {
        target: ['[title^="Flashcards for"]', '[title^="Use the Highlighter"]'],
        title: "Flashcards and Quiz",
        text: say(
          "Study your marked words as flashcards, or take a quiz once you have a few.",
        ),
      },
      {
        target: ['input[type="date"]'],
        title: "Exam date",
        text: say(
          "Set the exam date to get a countdown here and in the Planner.",
        ),
      },
    ],
  },
  {
    id: "word",
    name: "Words",
    steps: [
      {
        target: ['[aria-label^="Look up a word"]'],
        title: "Look up a word",
        text: (c) =>
          `Type a word in English or Tagalog and save its meaning here.${c.laptop ? " Ctrl+D looks up the words you selected, anywhere in Neotes." : ""}`,
      },
      {
        target: ['button[class*="bg-words"]'],
        title: "Study",
        text: say("Study your saved words as flashcards or a quiz."),
      },
    ],
  },
  {
    id: "schedule",
    name: "Schedule",
    steps: [
      {
        target: ['button[class*="bg-accent"]'],
        title: "Add a class",
        text: say(
          "Add each class with its days and times. It shows in the Planner and on the Today strip.",
        ),
      },
      {
        target: ['[aria-label="Schedule settings"]'],
        title: "Alerts",
        text: say("Turn on alerts before each class, and more, here."),
      },
    ],
  },
  {
    id: "password",
    name: "Passwords",
    steps: [
      {
        target: ["details"],
        title: "Locked with your PIN",
        text: say(
          "Your passwords are encrypted with your PIN. Open this to see how. Nobody can recover a forgotten PIN.",
        ),
      },
      {
        target: [
          '[aria-label="Add an account"]',
          '[aria-label="Add another account"]',
        ],
        title: "Add accounts",
        text: say(
          "Add an account with its username and password. It locks again after 5 minutes.",
        ),
      },
    ],
  },
  {
    id: "website",
    name: "Websites",
    steps: [
      {
        target: ['[aria-label^="Paste a link"]'],
        title: "Save a link",
        text: say(
          "Paste a link and add a short note, so you know why you saved it.",
        ),
      },
    ],
  },
  {
    id: "capture",
    name: "Quick capture page",
    steps: [
      {
        target: ['[aria-label="Jot something down"]'],
        title: "Jot it down",
        text: say("Type and press Enter. Sort it later."),
      },
      {
        target: [
          '[data-guide="capture-lines"]',
          'section[aria-label="Quick capture"]',
        ],
        title: "Add to a neote",
        text: say(
          "Tap a line to add it to one of your neotes. Added lines stay here, marked.",
        ),
      },
      {
        target: ['[data-guide="sort"]'],
        title: "Sort with AI",
        text: (c) =>
          c.aiOn
            ? "Let the AI suggest a neote for every line at once. You check them before anything moves."
            : "With AI help on (in Settings), Sort with AI suggests a neote for every line at once.",
      },
    ],
  },
  {
    id: "planner",
    name: "Planner page",
    steps: [
      {
        target: [
          'section[aria-label="Planner"] [role="group"][aria-label="Show"]',
        ],
        title: "Day, Week, Month",
        text: say("Switch how much you see at once."),
      },
      {
        target: ['[aria-label="New to-do"]'],
        title: "Add a to-do",
        text: say("Add a to-do for the day you picked."),
      },
    ],
  },
];

export const tours: Tour[] = [main, ...minis];
export const tourOf = (id: string) =>
  tours.find((tour) => tour.id === id) ?? null;

/** The mini guide for a kind of neote, besides the one for every neote. */
export const miniFor = (type: NoteType): string | null =>
  type === "grocery"
    ? "todo"
    : minis.some((tour) => tour.id === type)
      ? type
      : null;

const SEEN = "neotes-guide-seen";
const OFFERED = "neotes-guide-offered";

const seen = (): string[] => {
  try {
    return JSON.parse(
      globalThis.localStorage?.getItem(SEEN) ?? "[]",
    ) as string[];
  } catch {
    return [];
  }
};
const markSeen = (id: string) =>
  globalThis.localStorage?.setItem(
    SEEN,
    JSON.stringify([...new Set([...seen(), id])]),
  );

type State = {
  /** The welcome pop-up is showing. */
  welcome: boolean;
  tour: Tour | null;
  step: number;
  /** Mini guides waiting for the one showing to end. */
  queue: string[];
};

let state: State = { welcome: false, tour: null, step: 0, queue: [] };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};

export function useGuide() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** Once on each device: on the first start, or the first sign-in on it. */
export function offerWelcome() {
  // Counted as offered once it is answered, so closing the app first brings it back.
  if (globalThis.localStorage?.getItem(OFFERED)) return;
  set({ welcome: true });
}

export function startTour(id: string) {
  const tour = tourOf(id);
  if (!tour) return;
  markSeen(id);
  globalThis.localStorage?.setItem(OFFERED, "1");
  set({
    welcome: false,
    tour,
    step: 0,
    queue: state.queue.filter((one) => one !== id),
  });
}

export const skipWelcome = () => {
  markSeen("main");
  globalThis.localStorage?.setItem(OFFERED, "1");
  set({ welcome: false });
  next();
};

/** Ends the tour showing, then starts the next mini guide waiting, if any. */
function next() {
  const [first, ...rest] = state.queue.filter((id) => !seen().includes(id));
  if (first) {
    markSeen(first);
    set({ tour: tourOf(first), step: 0, queue: rest });
  } else set({ tour: null, step: 0, queue: [] });
}

export const endTour = () => next();
/** The main guide was finished or skipped on this device. */
export const mainGuideDone = () => seen().includes("main");
export const goStep = (step: number) => set({ step });

/** Shows a mini guide the first time its part opens, after any guide that is showing. */
export function useMiniGuide(...ids: (string | null)[]) {
  const key = ids.join(",");
  useEffect(() => {
    const fresh = ids.filter(
      (id): id is string =>
        id !== null && !seen().includes(id) && !state.queue.includes(id),
    );
    if (fresh.length === 0) return;
    // Before the main guide is done or skipped, mini guides wait for another visit.
    if (state.welcome || state.tour?.id === "main" || !seen().includes("main"))
      return;
    // Another mini guide is showing: this one comes after it.
    if (state.tour) {
      set({ queue: [...state.queue, ...fresh] });
      return;
    }
    const [first, ...rest] = fresh;
    markSeen(first);
    set({ tour: tourOf(first), step: 0, queue: [...state.queue, ...rest] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
