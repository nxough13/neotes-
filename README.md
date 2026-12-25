# Neotes

A better Notepad for the desktop: a small tile-and-notebook window docked to the corner of your screen, opened with a global hotkey, with to-dos, reminders, word lookup, study reviewers and prompt drafts.

Planning docs live in [`docs/`](docs/):
- [features.md](docs/features.md): what Neotes does, by release
- [plan.md](docs/plan.md): build phases
- [tools.md](docs/tools.md): tech stack
- [designs.md](docs/designs.md): chosen look (Tiles + Notebook)

## Run it

Needs Node.js, Rust and the Microsoft C++ Build Tools (see [tools.md](docs/tools.md)).

```
npm install
npm run tauri dev
```

The first run takes a few minutes; later runs take seconds. `npm run dev` shows only the screens in a browser, without the desktop window.

- **Ctrl+Alt+Q** shows or hides Neotes, **Ctrl+Alt+W** switches between Widget (under other windows) and Floating (on top).
- The icon near the clock has Open, Hide, Move to corner, Start with Windows and Quit.
- "Start with Windows" works only in an installed build, so it is greyed out in `tauri dev`.

## Install it

```
npm run tauri build
```

This makes the installer in `src-tauri/target/release/bundle/nsis/`. Quit any running Neotes (also `tauri dev`) before opening the installed one, because only one can run at a time.

## Where notes are kept

Notes are stored on the laptop, inside the app's own web view (IndexedDB), and also online once you sign in under Settings > Sync. `npm run tauri dev` and the installed app keep **separate** notes, so notes written in one do not show in the other.

## Sync

Sync needs a Supabase project. Run `supabase/schema.sql`, `supabase/admin.sql`, `supabase/account-status.sql` and `supabase/limits.sql` in its SQL Editor, in that order, add `http://127.0.0.1:43110` (the app) and `http://localhost:1420` (`npm run dev`) to its Redirect URLs, and put its URL and publishable key in `src/lib/cloudConfig.ts`. Until then the Sync setting is hidden.

Sign-in codes need your own email sender: turn on custom SMTP in Supabase, then paste `supabase/sign-in-email.html` into both the "Confirm sign up" and "Magic link or OTP" emails. Without it, Supabase emails a one-time link, and only to members of the project.

Notes are always saved on the device first. `src/lib/sync.ts` sends and fetches changes and combines edits from two devices, `src/lib/cloud.ts` talks to Supabase, and `src-tauri/src/sign_in.rs` receives the sign-in link. Note history stays on each device.

Passwords neotes never leave the device. `src/lib/vault.ts` encrypts them with a random key (AES-GCM), and that key with the PIN (PBKDF2), so a forgotten PIN cannot be recovered. `src-tauri/src/clipboard.rs` keeps copied passwords out of the Windows clipboard history and clears them after 30 seconds. `src-tauri/src/website.rs` reads the name and icon of saved links.

## Where things are

- `src/`: the screens (React). Colors, fonts and shapes are in `src/index.css`.
- `src-tauri/src/`: the desktop window (Rust). `panel.rs` is the window, `placement.rs` the docking maths, `tray.rs` the tray icon. Tests: `cargo test` in `src-tauri`.
- `src/lib/`: storage and note history (`db.ts`), search, export, auto save (`autosave.ts`), templates, theme and open tabs. Tests: `npm test`.
- `src/editor/`: what the text editor can do beyond plain text (checklists, reviewer lines).
