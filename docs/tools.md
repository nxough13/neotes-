# Neotes tools and stack

Everything here is free. Most of it is web app skills you already have; only the desktop wrapper is new.

## At a glance

| Part | Tool | Why |
|---|---|---|
| Language | TypeScript | JavaScript with types, catches mistakes early |
| UI | React | Components for tiles, tabs, pages |
| Build tool | Vite | Fast dev server and builds |
| Styling | Tailwind CSS | Quick styling; design colors become Tailwind theme values |
| Animations | Motion for React (`motion` package, formerly Framer Motion) | Tile-to-page growth, sheets, ticks |
| Desktop app | Tauri v2 | Wraps the web app into a small Windows program |
| Phone app | PWA (installable web app) | Same code installed on Android from Chrome |
| Local storage | IndexedDB via Dexie.js | Notes saved on the device first, works offline |
| Sync, login, cloud DB | Supabase (free tier) | Postgres database, passwordless login, live sync |
| Text editor | Tiptap | Plain text by default, formatting bar when wanted, checklists |
| Icons | Lucide | Simple stroke icons |
| Dates / reminders | chrono-node | Reads "tomorrow 6pm" into a date |
| Dictionary (v2) | Free Dictionary API (English, with synonyms and antonyms), Wiktionary (Tagalog, spelling suggestions), Wikipedia (names and phrases) + bundled Tagalog-English word list | Word lookup; "Search on Google" only opens the browser |
| AI (v3) | Google Gemini free tier, Groq as backup | Tidy up, fix grammar |
| Code hosting | GitHub (private repo) | Saves your code and history |
| Testing | Vitest + Playwright | Unit tests and click-through tests |

## Desktop: Tauri v2 plugins
Tauri handles the parts a browser cannot do. You install a plugin and call it from TypeScript; you rarely touch Rust.

| Need | Plugin / feature |
|---|---|
| Ctrl+Alt+Q and Ctrl+Alt+Space anywhere | `global-shortcut` |
| Start with Windows | `autostart` |
| Reminder pop-ups | `notification` |
| Tray icon | built-in tray API |
| Docked lower-right, remember size/position | window API + `window-state` |
| Widget mode (under other windows) vs Floating (on top) | window `setAlwaysOnBottom` / `setAlwaysOnTop` |
| Export .txt / .md files | `dialog` + `fs` |
| Updates later | `updater` |

## What you need to install (once)
1. **Node.js LTS** (includes npm).
2. **VS Code** with the Tailwind CSS, ESLint and rust-analyzer extensions.
3. **Rust** via rustup (Tauri needs it to build the .exe).
4. **Microsoft C++ Build Tools** ("Desktop development with C++"). WebView2 is already on Windows 10/11.
5. **Git** and a **GitHub** account.
6. A free **Supabase** account (needed from v2).

## How the pieces fit
```
React + Tailwind + Motion UI
        |
  Dexie (IndexedDB)  <-- every keystroke saves here first
        |
  Sync worker  <-->  Supabase (when online, v2)
        |
Tauri (Windows .exe)  /  PWA (Android)
```

## Free tier notes
- Supabase free: about 500 MB database, plenty for text notes. Free projects pause after about a week with no activity; opening the app wakes it, or it can be un-paused in the dashboard.
- Gemini and Groq free limits change often; check them again before building v3.
- Tauri builds are free; code signing for Windows is optional (without it Windows shows a "SmartScreen" warning the first time you run it, which is fine for personal use).

## Sources
- [Tauri global-shortcut plugin releases](https://v2.tauri.app/release/global-shortcut/v2.3.1/)
- [Tauri autostart plugin](https://v2.tauri.app/release/autostart/v2.7.0/)
- [Supabase pricing](https://supabase.com/pricing) and [free project pausing](https://supabase.com/kb/faqs/platform/free-project-pausing)
- [Motion for React upgrade guide](https://motion.dev/docs/react-upgrade-guide)
