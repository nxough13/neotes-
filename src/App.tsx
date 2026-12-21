import { Layers2, Maximize2, Minimize2, Pin, X } from "lucide-react";
import { motion } from "motion/react";
import { IconButton } from "./components/IconButton";
import { usePanel } from "./lib/panel";

const noteTypes = [
  { name: "To-do", hint: "Checklists and groceries", color: "bg-todo" },
  { name: "Notes", hint: "Anything on your mind", color: "bg-notes" },
  { name: "Words", hint: "Meanings you looked up", color: "bg-words" },
  { name: "Reviewer", hint: "Terms and answers", color: "bg-reviewer" },
  { name: "Prompts", hint: "Drafts for AI chats", color: "bg-prompt" },
  { name: "Blank", hint: "An empty page", color: "bg-blank" },
];

export default function App() {
  const panel = usePanel();

  return (
    // The right and bottom padding leave room for the panel's hard shadow.
    <div className="h-full pr-2 pb-2">
      <main className="flex h-full flex-col overflow-hidden rounded-panel border-[2.5px] border-ink bg-surface shadow-panel">
        <header
          data-tauri-drag-region
          className="flex shrink-0 cursor-grab items-center gap-2 border-b-2 border-ink px-4 py-3"
        >
          <h1 className="pointer-events-none mr-auto font-display text-2xl font-bold tracking-tight">
            neotes<span className="text-accent">.</span>
          </h1>
          <IconButton
            icon={panel.floating ? Pin : Layers2}
            label={
              panel.floating
                ? "Floating on top. Switch to Widget (Ctrl+Alt+W)"
                : "Widget, under other windows. Switch to Floating (Ctrl+Alt+W)"
            }
            pressed={panel.floating}
            onClick={panel.toggleFloating}
          />
          <IconButton
            icon={panel.expanded ? Minimize2 : Maximize2}
            label={panel.expanded ? "Shrink" : "Expand"}
            onClick={panel.toggleExpanded}
          />
          <IconButton icon={X} label="Hide (Ctrl+Alt+Q)" onClick={panel.hide} />
        </header>

        <div className="flex min-h-0 flex-1">
          <section
            aria-label="Note types"
            className={`overflow-y-auto p-4 ${panel.expanded ? "w-80 shrink-0 border-r-2 border-ink" : "flex-1"}`}
          >
            <p className="mb-3 text-sm">Your notes will live here as tiles, one color per type.</p>
            <ul className="grid grid-cols-2 gap-3">
              {noteTypes.map((type) => (
                <li
                  key={type.name}
                  className={`min-h-24 rounded-tile border-2 border-ink p-3 text-on-type ${type.color}`}
                >
                  <h2 className="font-display font-bold">{type.name}</h2>
                  <p className="text-sm leading-snug">{type.hint}</p>
                </li>
              ))}
            </ul>
          </section>

          {panel.expanded && (
            <motion.section
              aria-label="Open note"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="ruled-paper min-w-0 flex-1 overflow-y-auto pt-8 pr-6 pl-14"
            >
              <h2 className="font-display text-2xl leading-8 font-bold">No note open</h2>
              <p className="leading-8">An open note will show here, on its own page.</p>
            </motion.section>
          )}
        </div>

        <footer className="shrink-0 border-t-2 border-ink px-4 py-2 text-xs">
          {panel.blockedHotkeys.length > 0
            ? `Another app is using ${panel.blockedHotkeys.join(" and ")}. Open Neotes from the icon near the clock.`
            : "Ctrl+Alt+Q shows or hides Neotes"}
        </footer>
      </main>
    </div>
  );
}
