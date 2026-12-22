# Neotes build plan

Goal: build Neotes step by step so there is a usable app early. Each phase ends with something you can open and use. Tools are in tools.md, features in features.md, the look in designs.md.

Rough pace assumes part-time evenings and weekends; adjust freely.

## Phase 0: setup (1 to 2 days)
1. Install Node.js LTS, VS Code, Rust (rustup), Microsoft C++ Build Tools, Git.
2. Create a private GitHub repo `neotes`.
3. Scaffold: `npm create tauri-app@latest` (React + TypeScript + Vite).
4. Add Tailwind, Motion (`motion`), Dexie, Lucide, Tiptap.
5. Put the design tokens (colors, fonts, radii, shadows from designs.md) into the Tailwind config.
6. Run `npm run tauri dev` and see an empty Neotes window. Commit.

**Done when:** a blank Neotes window opens on your laptop.

## Phase 1: the window (3 to 5 days)
1. Small 400 x 560 window, no default title bar (custom header), docked to the lower-right above the taskbar.
2. Widget mode (always on bottom) by default; Floating (always on top) switch and Ctrl+Alt+W.
3. Global hotkey Ctrl+Alt+Q to show/hide.
4. Tray icon (open, hide, quit), start with Windows, remember size and position.
5. Expand button: grow to the list + page layout.

**Done when:** you can press Ctrl+Alt+Q anywhere and Neotes pops up in the corner.

## Phase 2: notes that save themselves (1 week)
1. Data model in Dexie: `notes` (id, type, title, content, color, pinned, tags, createdAt, updatedAt, deletedAt) and `noteVersions`.
2. Home tile grid reading from Dexie, with filter chips.
3. Open a tile into the notebook page (ruled paper, tabs for open notes).
4. Tiptap editor, plain by default; Aa formatting bar.
5. Auto save on a 500 ms pause, Saved/Saving dot.
6. Delete to Trash with Undo toast.

**Done when:** you can write notes, close the app, reopen, and everything is there.

## Phase 3: the "+" flow and note types (1 to 2 weeks)
1. "+" sheet: "What are you making?" with type chips.
2. Template picker per type with previews.
3. To-do: checkboxes, sub-tasks, reorder, Done section, progress, uncheck all.
4. Grocery: quantities and sections.
5. Prompt draft: counts, Copy button, structured template, auto expand.
6. Reviewer: `term :: answer` pairs, headings, exam date, hide answers.
7. Typing shortcuts (`[ ]`, `-`) and plain note to checklist conversion.

**Done when:** every v1 note type works from the "+" button.

## Phase 4: organize and polish v1 (1 week)
1. Search: Ctrl+F in note, Ctrl+K everything.
2. Pin, colors, #tags, sorting.
3. Note history and restore.
4. Export .txt / .md.
5. Light, dark, follow system.
6. Animations pass: tile to page, sheet, ticks, tab slide, button press; reduced motion.
7. Keyboard shortcuts list.
8. Build the installer (`npm run tauri build`) and use it daily.

**Milestone: Version 1.** Neotes replaces Notepad on your laptop.

## Phase 5: account and sync (1 to 2 weeks)
1. Supabase project: `notes` table mirroring Dexie, row level security (each user sees only their notes).
2. Passwordless sign-in: a link by email first (free Supabase projects cannot send codes since June 2026), then Google.
3. Sync worker: push local changes, pull remote ones, live updates via Supabase Realtime.
4. Conflicts: keep both versions and let you pick.
5. Setting to turn sync off.

## Phase 5b: Notebook lists look and new neote types (before the phone app)
1. One-row filter carousel and Today strip on home.
2. Passwords neote (PIN, auto-lock, copied passwords cleared after 30 s), saved on this device only for now.
3. Websites neote and the "not opened in a while" alert.
4. Planner: Day, Week and Month. Its times do not notify yet; that comes with reminders in Phase 7.
5. "Synced + PIN" and "Send to phone" for passwords come with Phase 6.
6. Schedule neote (approved 2026-12-22, built before the phone): templates, optional start and end dates, add class with an overlap check, Week timetable and Day cards, cancel or move one day only, linked neotes, classes behind to-dos in the Planner and on the Today strip, and a "Be notified for each class" checkbox (a notification 30 minutes before each class while Neotes runs). Done when you can enter your whole class schedule and get a notification before each class.

## Phase 6: Android phone app (1 week)
1. Make the web build a PWA (manifest, icons, service worker for offline).
2. Phone layout: full-width tiles, full-screen page, bottom "+".
3. Host the web build for free (GitHub Pages, Netlify or Cloudflare Pages) and install from Chrome.

Done 2026-12-22: the web build is an installable app (vite-plugin-pwa, offline after the first visit) with a full-screen phone layout, a touch Highlighter (tap a word, select the meaning, tap "Highlight as its meaning"), and laptop-only buttons and settings hidden. It is hosted on neo's free Cloudflare account as Workers static assets at https://neotes.neotes.workers.dev, uploaded from the laptop with `npm run deploy:web` (run `npx wrangler login` once). `public/_headers` sets the security headers. Next: Synced + PIN and Send to phone for passwords, the quick capture box, then phone notifications.

## Phase 7: reminders (1 to 2 weeks)
1. Clock chip on checklist items; date/time picker with quick options.
2. Natural language with chrono-node ("tomorrow 6pm", "every 15th").
3. Repeats, snooze, Done from the notification.
4. Laptop: Tauri notifications. Phone: web push via a free Supabase Edge Function.
5. Today view and missed reminders.

Done on the laptop in 1.4.0 (2026-12-22): steps 1, 2, 3, 5 and the laptop half of 4. Done and Snooze sit on a card inside Neotes, because Windows notifications from Tauri have no buttons on desktop. Phone push comes with Phase 6.

## Phase 8: word lookup and study (2 weeks)
1. [x] Word lookup note type: English from the Free Dictionary API, Tagalog from Wiktionary (1.5.0); detect the language; "Did you mean".
2. [x] Ctrl+D lookup on selected words (inside Neotes); offline words filled in later.
3. [x] Word list screen with tags, sort, learned.
4. [x] Flashcards and quizzes shared by Word list and Reviewer notes; exam countdown.
5. [x] Quick capture box (Ctrl+Alt+Space, `?word`). Each capture is its own Note; ?word can be added to Words. Synced + PIN passwords done too (1.7.0); Send to phone dropped at neo's choice.

**Milestone: Version 2.** Notes on laptop and phone, reminders, word lookup, studying.

## Phase 9: version 3 extras (ongoing)
1. Custom templates, prompt snippets, variables, prompt library.
2. Spaced repetition scheduling.
3. AI connector (Gemini free tier, Groq backup): Tidy up, Fix grammar, summarize, list from paragraph, reviewer questions. Always preview then accept.
4. Backup/restore, CSV export, .txt import.
5. End-to-end encryption.
6. Phone widget.

## Habits that keep it smooth
- Commit to GitHub after every working step.
- Keep notes saving locally first; sync is an add-on, never a requirement.
- Test on the real Windows desktop often, since window behavior differs from the browser.
- Build one note type fully before starting the next.
