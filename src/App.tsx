import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeft,
  CalendarDays,
  Cloud,
  CloudAlert,
  CloudOff,
  Inbox,
  Layers2,
  Maximize2,
  Minimize2,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { AccountChoice } from "./components/AccountChoice";
import { AccountEnded } from "./components/AccountEnded";
import { PrivateAccountScreens } from "./components/PrivateAccount";
import { PageCrash } from "./components/CrashScreen";
import { EmptyPage } from "./components/EmptyPage";
import { Home } from "./components/Home";
import { IconButton } from "./components/IconButton";
import { ModeHint } from "./components/ModeHint";
import { Guide } from "./components/Guide";
import { WidgetOffer } from "./components/WidgetOffer";
import { offerWelcome, startTour } from "./lib/guide";
import { useAi } from "./lib/ai";
import { NewNoteSheet } from "./components/NewNoteSheet";
import { NotePage } from "./components/NotePage";
import { PasswordsPage } from "./components/PasswordsPage";
import { Planner } from "./components/Planner";
import { SearchSheet } from "./components/SearchSheet";
import { syncStatusText } from "./components/SyncSettings";
import { SettingsSheet } from "./components/SettingsSheet";
import { Tabs } from "./components/Tabs";
import { SchedulePage } from "./components/SchedulePage";
import { WordsPage } from "./components/WordsPage";
import { QuickCapturePage } from "./components/QuickCapturePage";
import { gatherCaptures, strayCapture } from "./lib/captureTo";
import { LookupSheet } from "./components/LookupSheet";
import { WebsitesPage } from "./components/WebsitesPage";
import { saveNow } from "./lib/autosave";
import { syncNow, useCloud } from "./lib/cloud";
import { updateNow, useUpdateReady } from "./lib/update";
import { createNote, db, QUICK_ID, updateNote, type Note } from "./lib/db";
import { countTasks, countWords, toText } from "./lib/noteText";
import { cardsOf } from "./lib/study";
import { useOpenNotes } from "./lib/openNotes";
import { isReadable } from "./lib/readable";
import { usePanel } from "./lib/panel";
import { findTasks } from "./lib/planner";
import { useLook } from "./lib/theme";
import { markOpened } from "./lib/unopened";
import { useNow } from "./lib/useNow";
import { useStable } from "./lib/useStable";
import { accountsText } from "./lib/vault";
import { websitesIn } from "./lib/websites";
import { scheduleIn } from "./lib/schedule";
import { wordsIn } from "./lib/words";
import { useClassAlerts } from "./lib/classAlerts";
import { useReminders } from "./lib/useReminders";
import { ringing } from "./lib/reminders";
import { ReminderCards } from "./components/ReminderCards";
import { android, desktop } from "./lib/platform";
import { takeWidgetActions } from "./lib/androidWidget";

const UNDO_MS = 10_000;

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function summary({ id, type, content }: Note): string {
  if (type === "todo" || type === "grocery") {
    const { total, done } = countTasks(content);
    return plural(total - done, "item") + " left";
  }
  if (type === "password") return accountsText(id, content);
  if (type === "website") return plural(websitesIn(content).length, "link");
  if (type === "word") return plural(wordsIn(content).length, "word");
  if (type === "schedule") {
    const count = scheduleIn(content).lessons.length;
    return `${count} ${count === 1 ? "class" : "classes"}`;
  }
  if (type === "reviewer")
    return plural(cardsOf({ type, content } as Note).length, "flashcard");
  if (type === "prompt") {
    const { length } = toText(content);
    // About four characters per token is the usual rule of thumb for English.
    return `${plural(countWords(content), "word")}, ${plural(length, "character")}, about ${plural(Math.ceil(length / 4), "token")}`;
  }
  return plural(countWords(content), "word");
}

/** The other version of a note that was changed on two devices at once. */
const rivalOf = (note: Note, notes: Note[]) =>
  notes.find(
    (other) =>
      !other.deletedAt &&
      (other.id === note.conflictOf || other.conflictOf === note.id),
  );

/** The phone layout: in a browser, or the Android app. */
const web = !desktop;

/** A screen wide enough for the list and a neote side by side. */
function useWide() {
  const query = "(min-width: 768px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setWide(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return wide;
}

export default function App() {
  const all = useLiveQuery(() => db.notes.toArray());
  // One that cannot be shown must not take the rest down with it.
  const notes = useMemo(() => all?.filter(isReadable), [all]);
  // Wait for the notes, so a remembered open note does not flash the home screen first.
  return (
    all && notes && <Neotes notes={notes} hidden={all.length - notes.length} />
  );
}

type NeotesProps = {
  notes: Note[];
  /** How many more there are that cannot be shown. */
  hidden: number;
};

function Neotes({ notes, hidden }: NeotesProps) {
  const panel = usePanel();
  const wide = useWide();
  const look = useLook();
  const cloud = useCloud();
  const ai = useAi();
  // What was done on the Android home screen widget: ticks, and "+" for a new neote.
  useEffect(() => {
    if (!android) return;
    const take = () =>
      void takeWidgetActions()
        .then((wantsNew) => {
          if (!wantsNew) return;
          open.goHome();
          setSheet("new");
        })
        .catch(console.error);
    take();
    const visible = () => document.visibilityState === "visible" && take();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", take);
    const timer = setInterval(visible, 3000);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", take);
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The "+" on the desktop widget opens Neotes on "make a neote".
  useEffect(() => {
    if (web) return;
    const stop = listen("widget-new", () => {
      open.goHome();
      setSheet("new");
    });
    return () => void stop.then((unlisten) => unlisten());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Once on each device, a little after it starts.
  useEffect(() => {
    const timer = setTimeout(offerWelcome, 1200);
    return () => clearTimeout(timer);
  }, []);
  const cloudText = cloud.enabled
    ? syncStatusText[cloud.status]
    : "Sync is off";
  const CloudIcon =
    !cloud.enabled || cloud.status === "offline"
      ? CloudOff
      : cloud.status === "error"
        ? CloudAlert
        : Cloud;
  // The Quick capture page has its own button, and is never listed with the neotes.
  const openable = useMemo(
    () => notes.filter((note) => note.id !== QUICK_ID),
    [notes],
  );
  // Saved templates open in tabs to be edited, but are offered under "+", not listed.
  const listed = useMemo(
    () => openable.filter((note) => !note.template),
    [openable],
  );
  const quickNote = notes.find((note) => note.id === QUICK_ID);
  useEffect(() => {
    if (notes.some(strayCapture)) gatherCaptures().catch(console.error);
  }, [notes]);
  const open = useOpenNotes(openable);
  const { tabs, active, closeTab, closeAll } = open;
  const [planning, setPlanning] = useState(false);
  const [capturing, setCapturing] = useState(false);
  /** The planner or the Quick capture page is showing instead of a neote. */
  const side = planning || capturing;
  const [syncMenu, setSyncMenu] = useState(false);
  const updateReady = useUpdateReady();
  const now = useNow();
  // On Android, alerts are set on the phone ahead of time (androidAlerts.ts) instead.
  useClassAlerts(android ? [] : notes);
  const tasks = useMemo(() => findTasks(notes), [notes]);
  useReminders(android ? [] : tasks);
  const ringingNow = useMemo(() => ringing(tasks, now), [tasks, now]);
  const openCapture = () => {
    void saveNow();
    setPlanning(false);
    setCapturing(true);
  };
  const openNote = (id: string) => {
    if (id === QUICK_ID) return openCapture();
    setPlanning(false);
    setCapturing(false);
    open.openNote(id);
  };
  const goHome = () => {
    setPlanning(false);
    setCapturing(false);
    open.goHome();
  };
  const openPlanner = () => {
    void saveNow();
    setCapturing(false);
    setPlanning(true);
  };

  const activeId = active?.id;
  useEffect(() => {
    if (activeId) markOpened([activeId]).catch(console.error);
  }, [activeId]);

  const [sheet, setSheet] = useState<
    "new" | "search" | "settings" | "lookup" | null
  >(null);
  /** The words selected when Ctrl+D was pressed. */
  const [lookupStart, setLookupStart] = useState("");
  const [trashed, setTrashed] = useState<Note | null>(null);

  useEffect(() => {
    if (!trashed) return;
    const timer = setTimeout(() => setTrashed(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [trashed]);

  const Page =
    active?.type === "password"
      ? PasswordsPage
      : active?.type === "website"
        ? WebsitesPage
        : active?.type === "schedule"
          ? SchedulePage
          : active?.type === "word"
            ? WordsPage
            : NotePage;

  // Tabs slide the way you move along them, like turning a page.
  const position = tabs.findIndex((note) => note.id === active?.id);
  const lastPosition = useRef(position);
  const slideFrom = position >= lastPosition.current ? 32 : -32;
  const switchedTab =
    position >= 0 &&
    lastPosition.current >= 0 &&
    position !== lastPosition.current;
  useEffect(() => {
    lastPosition.current = position;
  }, [position]);

  const closeSheet = useCallback(() => setSheet(null), []);

  const moveToTrash = async (note: Note) => {
    await saveNow();
    await updateNote(note.id, { deletedAt: Date.now() });
    closeTab(note.id);
    setTrashed(note);
  };

  // Prompts need room, so opening one expands the window and leaving it shrinks it back.
  const lastActive = useRef(active?.id);
  const expandedForPrompt = useRef(false);
  useEffect(() => {
    if (active?.id === lastActive.current) return;
    lastActive.current = active?.id;
    if (active?.type === "prompt") {
      if (!panel.expanded) {
        expandedForPrompt.current = true;
        panel.setExpanded(true);
      }
    } else if (expandedForPrompt.current) {
      expandedForPrompt.current = false;
      panel.setExpanded(false);
    }
  });

  const resize = () => {
    expandedForPrompt.current = false;
    panel.setExpanded(!panel.expanded);
  };

  // Runs before the editor sees the key, because some of these mean something there too.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      const run = () => {
        if (key === "tab" && tabs.length > 0) {
          const step = event.shiftKey ? -1 : 1;
          const start = position < 0 && step < 0 ? 0 : position;
          return () =>
            openNote(tabs[(start + step + tabs.length) % tabs.length].id);
        }
        if (event.shiftKey) return;
        if (key === "n") return () => setSheet("new");
        if (key === "k" || (key === "f" && (side || !active)))
          return () => setSheet("search");
        if (key === "p") return openPlanner;
        if (key === "d")
          return () => {
            // A short selection is a word to look up; a long one is not.
            const selected = window.getSelection()?.toString().trim() ?? "";
            setLookupStart(
              selected.length <= 40
                ? selected.split(/\s+/).slice(0, 3).join(" ")
                : "",
            );
            setSheet("lookup");
          };
        if (key === ",") return () => setSheet("settings");
        if (key === "e") return resize;
        if (key === "w")
          return () => (side ? goHome() : active && closeTab(active.id));
      };
      const action = run();
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const openFromHome = useStable(openNote);
  // The first one ends up in front.
  const openAll = useStable((ids: string[]) =>
    [...ids].reverse().forEach(openNote),
  );
  const showPlanner = useStable(openPlanner);
  const trashFromHome = useStable((note: Note) => void moveToTrash(note));
  const showNew = useCallback(() => setSheet("new"), []);

  const noteCount = listed.filter((note) => !note.deletedAt).length;
  const home = (
    <Home
      notes={listed}
      hidden={hidden}
      tasks={tasks}
      now={now}
      activeId={side ? null : (active?.id ?? null)}
      grow={!panel.expanded && !side}
      onOpen={openFromHome}
      onOpenAll={openAll}
      onNew={showNew}
      onPlanner={showPlanner}
      onTrash={trashFromHome}
    />
  );

  return (
    // The right and bottom padding leave room for the panel's hard shadow.
    <div className={web ? "h-full" : "h-full pr-2 pb-2"}>
      <main
        className={`relative flex h-full flex-col overflow-clip bg-surface ${
          web
            ? "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            : "rounded-panel border-[2.5px] border-ink shadow-panel"
        }`}
      >
        <header
          data-tauri-drag-region
          className={`flex shrink-0 grabbable items-center border-b-2 border-ink px-4 py-3 ${web ? "gap-2" : "gap-1.5"}`}
        >
          {(active || side) && !panel.expanded && (
            <IconButton icon={ArrowLeft} label="All neotes" onClick={goHome} />
          )}
          {/* The laptop's small window has no room for the name next to all the buttons. */}
          <h1
            className={`pointer-events-none font-display text-2xl font-bold tracking-tight ${
              web
                ? ""
                : (active || side) && !panel.expanded
                  ? "hidden"
                  : "max-[389px]:hidden"
            }`}
          >
            neotes<span className="text-accent">.</span>
          </h1>
          <span className={`flex-1 ${web ? "-ml-2" : "-ml-1.5"}`} />
          <IconButton
            icon={Search}
            label="Search all neotes (Ctrl+K)"
            onClick={() => setSheet("search")}
          />
          <IconButton
            icon={Inbox}
            label="Quick capture"
            pressed={capturing}
            onClick={capturing ? goHome : openCapture}
          />
          <IconButton
            icon={CalendarDays}
            label="Planner (Ctrl+P)"
            pressed={planning}
            onClick={planning ? goHome : openPlanner}
          />
          {!web && (
            <IconButton
              icon={Layers2}
              label={
                panel.floating
                  ? "Floating: stays in front of other windows. Click for Widget (Ctrl+Alt+W)"
                  : "Widget: rests on the desktop. Click to keep it in front (Ctrl+Alt+W)"
              }
              pressed={panel.floating}
              onClick={panel.toggleFloating}
            />
          )}
          {(!web || wide) && (
            <IconButton
              icon={panel.expanded ? Minimize2 : Maximize2}
              label={panel.expanded ? "Shrink (Ctrl+E)" : "Expand (Ctrl+E)"}
              onClick={resize}
            />
          )}
          {!web && (
            <IconButton
              icon={X}
              label="Hide (Ctrl+Alt+Q)"
              onClick={panel.hide}
            />
          )}
        </header>

        <LayoutGroup>
          <div inert={sheet !== null} className="flex min-h-0 flex-1">
            {(panel.expanded || (!active && !side)) && (
              <section
                aria-label="Neotes"
                className={
                  panel.expanded
                    ? "w-80 shrink-0 border-r-2 border-ink"
                    : "min-w-0 flex-1"
                }
              >
                {home}
              </section>
            )}
            {planning ? (
              <section aria-label="Planner" className="min-w-0 flex-1">
                <Planner
                  tasks={tasks}
                  notes={notes}
                  now={now}
                  onOpenNote={openNote}
                />
              </section>
            ) : capturing ? (
              <section aria-label="Quick capture" className="min-w-0 flex-1">
                <QuickCapturePage
                  note={quickNote}
                  notes={listed}
                  onOpenNote={openNote}
                />
              </section>
            ) : active ? (
              <section
                aria-label="Open neote"
                className="flex min-w-0 flex-1 flex-col"
              >
                <Tabs
                  tabs={tabs}
                  activeId={active.id}
                  onOpen={openNote}
                  onClose={closeTab}
                  onCloseAll={closeAll}
                />
                <motion.div
                  key={active.id}
                  initial={switchedTab ? { x: slideFrom } : false}
                  animate={{ x: 0 }}
                  transition={{ duration: 0.18 }}
                  className="min-h-0 flex-1"
                >
                  <PageCrash onClose={() => closeTab(active.id)}>
                    <Page
                      key={active.type}
                      note={active}
                      rival={rivalOf(active, notes)}
                      onOpen={openNote}
                      grow={!panel.expanded}
                      onDelete={(note) => void moveToTrash(note)}
                    />
                  </PageCrash>
                </motion.div>
              </section>
            ) : (
              panel.expanded && (
                <section aria-label="Open neote" className="min-w-0 flex-1">
                  <EmptyPage onOpen={openNote} />
                </section>
              )
            )}
          </div>
        </LayoutGroup>

        <AnimatePresence>
          {sheet === "new" && (
            <NewNoteSheet
              notes={notes}
              onEditTemplate={(id) => {
                setSheet(null);
                openNote(id);
              }}
              onClose={closeSheet}
              onCreate={(type, template) => {
                setSheet(null);
                void createNote(type, template).then(openNote);
              }}
            />
          )}
          {sheet === "lookup" && (
            <LookupSheet
              start={lookupStart}
              onClose={closeSheet}
              onOpenList={(id) => {
                setSheet(null);
                openNote(id);
              }}
            />
          )}
          {sheet === "search" && (
            <SearchSheet
              notes={notes.filter((note) => !note.template)}
              onClose={closeSheet}
              onOpen={(id) => {
                setSheet(null);
                openNote(id);
              }}
            />
          )}
          {sheet === "settings" && (
            <SettingsSheet
              look={look}
              floating={panel.floating}
              onToggleFloating={panel.toggleFloating}
              corner={panel.corner}
              onDock={panel.dock}
              onClose={closeSheet}
              onGuide={(tour) => {
                setSheet(null);
                if (tour === "main") goHome();
                // After the sheet has slid away.
                setTimeout(() => startTour(tour), 350);
              }}
            />
          )}
        </AnimatePresence>

        <ModeHint floating={panel.floating} loaded={panel.loaded} />

        <Guide
          context={{
            laptop: !web,
            signedIn: Boolean(cloud.email),
            aiOn: ai.on,
          }}
          onStartMain={goHome}
        />
        <WidgetOffer />
        {cloud.otherAccount && <AccountChoice {...cloud.otherAccount} />}
        {!cloud.otherAccount && <PrivateAccountScreens />}
        {cloud.ended && !cloud.ended.seen && (
          <AccountEnded ended={cloud.ended} />
        )}

        {sheet === null && ringingNow.length > 0 && (
          <ReminderCards ringing={ringingNow} now={now} onOpenNote={openNote} />
        )}

        <AnimatePresence>
          {trashed && (
            <motion.div
              role="status"
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              className="absolute bottom-16 left-4 flex max-w-58 items-center gap-3 rounded-button border-2 border-ink bg-surface py-1.5 pr-1.5 pl-3 text-sm shadow-button"
            >
              <span className="truncate">
                {trashed.title || "Untitled"} moved to Trash
              </span>
              <button
                type="button"
                onClick={() => {
                  void updateNote(trashed.id, { deletedAt: null }).then(() =>
                    openNote(trashed.id),
                  );
                  setTrashed(null);
                }}
                className="h-9 shrink-0 rounded-button border-2 border-ink bg-todo px-3 font-bold text-on-type"
              >
                Undo
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {updateReady && (
          <div
            role="status"
            className="flex shrink-0 items-center gap-3 border-t-2 border-ink bg-todo px-4 py-2 text-sm font-bold text-on-type"
          >
            <span className="mr-auto">A new version of Neotes is ready.</span>
            <button
              type="button"
              onClick={updateNow}
              className="rounded-button border-2 border-ink bg-surface px-3 py-1 text-ink"
            >
              Update
            </button>
          </div>
        )}
        <footer
          inert={sheet !== null}
          className="flex shrink-0 items-center gap-3 border-t-2 border-ink py-1.5 pr-3 pl-4 text-xs"
        >
          <span className="shrink-0">
            {capturing
              ? "Quick capture"
              : active && !planning
                ? summary(active)
                : plural(noteCount, "neote")}
          </span>
          <span className="ml-auto text-right">
            {panel.blockedHotkeys.length > 0
              ? `Another app is using ${panel.blockedHotkeys.join(" and ")}. ${
                  panel.blockedHotkeys.every((keys) =>
                    keys.includes("quick capture"),
                  )
                    ? "Pick other keys in Settings."
                    : "Open Neotes from the icon near the clock."
                }`
              : (panel.expanded || !active) &&
                !web &&
                "Ctrl+Alt+Q shows or hides Neotes"}
          </span>
          <div className="flex shrink-0">
            {cloud.email && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSyncMenu((shown) => !shown)}
                  aria-label={`Signed in. ${cloudText}`}
                  aria-expanded={syncMenu}
                  title={`Signed in as ${cloud.email}. ${cloudText}`}
                  className="grid size-9 place-items-center rounded-button"
                >
                  <CloudIcon
                    size={18}
                    strokeWidth={2.4}
                    className={
                      cloud.status === "syncing" ? "animate-pulse" : ""
                    }
                  />
                </button>
                {syncMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setSyncMenu(false)}
                    />
                    <div
                      role="dialog"
                      aria-label="Sync"
                      className="absolute right-0 bottom-full z-50 mb-2 w-60 rounded-tile border-2 border-ink bg-surface p-3 text-sm shadow-button"
                    >
                      <p className="font-bold">{cloudText}</p>
                      <p className="mt-0.5 opacity-70">
                        {cloud.lastSynced
                          ? `Last synced ${lastSyncedText(cloud.lastSynced, now.getTime())}`
                          : "Not synced yet on this device"}
                      </p>
                      <button
                        type="button"
                        disabled={cloud.status === "syncing" || !cloud.enabled}
                        onClick={() => void syncNow()}
                        className="mt-3 w-full rounded-button border-2 border-ink bg-todo px-3 py-2 font-bold text-on-type disabled:opacity-50"
                      >
                        {cloud.status === "syncing" ? "Syncing…" : "Sync now"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSyncMenu(false);
                          setSheet("settings");
                        }}
                        className="mt-1 w-full px-3 py-2 underline opacity-70"
                      >
                        Sync settings
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => look.setTheme(look.dark ? "light" : "dark")}
              aria-label={look.dark ? "Switch to light" : "Switch to dark"}
              title={look.dark ? "Switch to light" : "Switch to dark"}
              className="grid size-9 place-items-center rounded-button"
            >
              {look.dark ? (
                <Sun size={18} strokeWidth={2.4} />
              ) : (
                <Moon size={18} strokeWidth={2.4} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setSheet("settings")}
              aria-label="Settings"
              title="Settings (Ctrl+,)"
              className="grid size-9 place-items-center rounded-button"
            >
              <Settings size={18} strokeWidth={2.4} />
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}

/** "just now", "5 minutes ago", or a time such as "9:41 AM" for anything older than an hour. */
function lastSyncedText(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const time = new Date(at).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return new Date(at).toDateString() === new Date(now).toDateString()
    ? `at ${time}`
    : `${new Date(at).toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}
