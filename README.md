<div align="center">

<img src="public/icon.svg" alt="Neotes logo" width="96" />

# N E O T E S

### 📒 Open it here: <a href="https://neotes.neotes.workers.dev">https://neotes.neotes.workers.dev</a>

<img src="https://img.shields.io/badge/NOTES-FF6B4A?style=for-the-badge" alt="Notes" /> <img src="https://img.shields.io/badge/TO--DOS-111111?style=for-the-badge" alt="To-dos" /> <img src="https://img.shields.io/badge/REVIEWERS-FF6B4A?style=for-the-badge" alt="Reviewers" />

<img src="https://img.shields.io/badge/Tauri_2-111111?style=flat-square&logo=tauri&logoColor=FFD43B" alt="Tauri 2" /> <img src="https://img.shields.io/badge/React_19-111111?style=flat-square&logo=react&logoColor=9CC9FF" alt="React 19" /> <img src="https://img.shields.io/badge/TypeScript-111111?style=flat-square&logo=typescript&logoColor=9CC9FF" alt="TypeScript" /> <img src="https://img.shields.io/badge/Vite-111111?style=flat-square&logo=vite&logoColor=C9B6FF" alt="Vite" /> <img src="https://img.shields.io/badge/Tailwind_CSS_4-111111?style=flat-square&logo=tailwindcss&logoColor=7FD6E6" alt="Tailwind CSS 4" /> <img src="https://img.shields.io/badge/Rust-111111?style=flat-square&logo=rust&logoColor=FFB86B" alt="Rust" /> <img src="https://img.shields.io/badge/Supabase-111111?style=flat-square&logo=supabase&logoColor=8CE0B8" alt="Supabase" /> <img src="https://img.shields.io/badge/Cloudflare-111111?style=flat-square&logo=cloudflare&logoColor=FF9C85" alt="Cloudflare" />

<br />

<img src="docs/readme/hero.png" alt="Neotes on a laptop in the dark theme and on a phone in the light theme, with sample neotes shown as colored tiles and an open Reviewer on ruled paper" width="100%" />

</div>

<br />

A better Notepad for Windows, Android and the web. Home is a grid of colored tiles, one for each note. Open a tile and it becomes a notebook page with ruled paper and colored tabs. On the laptop it sits in a corner of the screen, and **Ctrl+Alt+Q** shows or hides it.

Notes are called **neotes** here.

## What it does

| | |
|---|---|
| 🟨 **To-do and Grocery** | Checklists with sub-tasks, times, reminders and repeats |
| 🟩 **Reviewer** | Highlight a word, then its meaning, and get flashcards and quizzes. Counts down to the exam |
| 🟦 **Words** | English and Tagalog meanings, short Wikipedia summaries for names and phrases, and a word list to study |
| 🟧 **Schedule** | Weekly classes or shifts, with an alert 30 minutes before |
| 🟪 **Notes, Prompts and Blank** | Plain pages, with formatting only when you want it |
| 🔗 **Websites** | Saved links with a short description and tags |
| 🔒 **Passwords** | Encrypted with your PIN. On this device only, or synced |
| 📅 **Planner** | To-dos, classes and exams by day, week or month |
| ⚡ **Quick capture** | **Ctrl+Alt+J** jots a thought from any app on the laptop |
| ✨ **AI help** | Fix grammar, tidy up, make flashcards. Off until you turn it on |

There is also a desktop widget, an Android home screen widget, search, your own templates, note history, backups, and dark and light themes.

<div align="center">
<img src="docs/readme/screens.png" alt="Four screens with sample neotes: a highlighted Reviewer, a flashcard, the Planner's day view and a weekly class schedule" width="100%" />
</div>

## Your data

- **Signing in is optional.** Without it, your neotes stay on your device.
- **When you sign in and sync,** your neotes are copied to an online database so your other devices can get them. Each account can only read its own. You choose the account type, and can change it later in Settings:

| | Private Account | Open Account |
|---|---|---|
| **Synced neotes** | Encrypted on your device before upload, titles included | Stored readable, except what's inside Passwords neotes |
| **Can the developer read the online copy?** | No | Yes, apart from what's inside Passwords neotes |
| **Opening them on a new device** | Approve it from a device you already use, or type your recovery code | Sign in with your email |
| **Reminder text on the server** | Encrypted. The time stays readable, so it can be sent on time | Readable |

> [!WARNING]
> **Keep your recovery code safe.** If you lose it and all your approved devices, nobody can open the online neotes of a Private Account, not even the developer. Only a backup file can help.
>
> Update Neotes on all your devices before choosing Private. Version 1.23.0 and older stop syncing with a Private Account.

The same made-up neote in the database, first in an Open Account, then in a Private Account (cut to its first 200 characters). "Encrypted" is just the title it was given.

**Open Account: readable**

<img src="docs/readme/open-account.png" alt="Database row of an Open Account: the title Encrypted and the text Text text text can be read" width="100%" />

**Private Account: scrambled**

<img src="docs/readme/private-account.png" alt="The same row in a Private Account: only scrambled characters" width="100%" />

- **What a Private Account doesn't hide:** your email and name, the account type, the kind of each approved device, how many neotes you have, their sizes, when they change, and reminder times. Neotes on your own device and in backup files are not encrypted.
- **Passwords neotes** are encrypted on your device with your PIN (PBKDF2 and AES-GCM) in both account types. "This device only" ones are never uploaded. A forgotten PIN can't be recovered.
- **Reminders of signed-in people** for the next two weeks are also copied to the Neotes server, which sends them to phones that use the web app.
- **Looking up a word** sends it to the Free Dictionary and Wiktionary, and to Wikipedia if it is a phrase or the dictionaries don't know it. Google gets it only if you press **Search on Google**. **AI help** sends the text you use it on to the AI, through the Neotes server. A Private Account's encryption doesn't cover it.

## Built with

| Part | Tools |
|---|---|
| Screens | React, TypeScript, Vite, Tailwind CSS, Motion, Tiptap, Lucide |
| Windows and Android apps | Tauri 2 (Rust), and Kotlin for the Android widget |
| Saved on the device | IndexedDB, through Dexie |
| Sign-in and sync | Supabase |
| Web app, phone reminders and AI help | Cloudflare Workers, D1 and Workers AI |

## Run it yourself

You need Node.js, Rust and the Microsoft C++ Build Tools (see [tools.md](docs/tools.md)).

```
git clone https://github.com/nxough13/neotes-.git
cd neotes-
npm install
npm run tauri dev
```

The first run takes a few minutes. `npm run dev` shows only the screens, in a browser.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests (`cargo test` in `src-tauri` runs the Rust ones) |
| `npm run tauri build` | Makes the Windows installer in `src-tauri/target/release/bundle/nsis/` |
| `npx tauri android build --apk --target aarch64` | Makes the Android app. Needs JDK 17, the Android SDK and NDK, and your own signing key |
| `npm run deploy:web` | Puts the web app and its server on your Cloudflare account |

Only one copy of the Windows app can run at a time, so quit the installed one before `tauri dev`. The two keep separate neotes.

<details>
<summary><b>Set up your own sync</b></summary>

<br />

1. Make a Supabase project. In its SQL Editor, run `supabase/schema.sql`, `supabase/admin.sql`, `supabase/account-status.sql` and `supabase/limits.sql`, in that order.
2. Add `http://127.0.0.1:43110` (the app) and `http://localhost:1420` (`npm run dev`) to its Redirect URLs.
3. Put its URL and publishable key in `src/lib/cloudConfig.ts`, and in `wrangler.jsonc` for the web app's server.
4. For sign-in codes, turn on custom SMTP in Supabase and paste `supabase/sign-in-email.html` into both the "Confirm sign up" and "Magic link or OTP" emails.

Neotes are always saved on the device first. `src/lib/sync.ts` sends and fetches changes, and combines edits made on two devices.

</details>

<details>
<summary><b>Where things are</b></summary>

<br />

- `src/`: the screens. Colors, fonts and shapes are in `src/index.css`.
- `src/lib/`: storage, sync, search, reminders, study, password encryption (`vault.ts`) and backups.
- `src/editor/`: what the text editor can do beyond plain text.
- `src-tauri/src/`: the Windows app: its window, tray icon, hotkeys, quick capture box and desktop widget.
- `src-tauri/gen/android/`: the Android app and its home screen widget.
- `worker/`: the server for phone reminders and AI help.
- `supabase/`: the online database.
- `docs/`: [features](docs/features.md), [plan](docs/plan.md), [tools](docs/tools.md) and [designs](docs/designs.md).

</details>

<br />

<div align="center">

<img src="https://img.shields.io/badge/MADE_BY_NEO-FFD43B?style=for-the-badge" alt="Made by neo" />

</div>
