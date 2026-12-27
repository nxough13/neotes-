# Neotes features

Full detail lives in the spec: [Neotes features and functionality spec](https://claude.ai/artifact/FM1PFxmh5oAkH4yqtQAt7h). This file is the checklist version, grouped by release.

## What Neotes is
A small, always-available notepad that sits in the lower-right corner of the Windows desktop, opens with a hotkey, saves itself, and syncs to an Android phone. Notepad's speed plus checklists, reminders, word lookup, prompt drafts, study reviewers, and optional free AI.

## Decisions (2026-12-21)
- Phone: Android, installed from Chrome as an app.
- Default window: Widget mode (pinned under other windows), switch to Floating (on top).
- Dictionary: English and Tagalog.
- AI: version 3, free tier only (Gemini first, Groq backup).
- Sign-in: passwordless (Google, or email one-time code).
- Formatting: plain text by default, formatting bar on demand (Aa button).
- Hotkeys: Ctrl+Alt+Q (show/hide), Ctrl+Alt+Space (quick capture).
- Encryption: version 3.
- Design: Tiles + Notebook (see designs.md), with Round 3 Design 2 "Notebook lists" for the home screen, passwords, planner and websites.
- Theme: dark by default.
- Naming: notes are called "neotes" in the app.
- Passwords: one neote holds many accounts. Storage per neote: this device only, synced with PIN encryption (default), or send to phone once.
- New Websites type for saved links.
- New Schedule type for class schedules (2026-12-22): classes repeat every week, start/end dates optional, one "notify 30 min before each class" checkbox per schedule.

## Version 1: a better Notepad on the laptop
**Window**
- [x] Small panel docked lower-right (about 400 x 560), Widget mode by default
- [x] Floating/Widget switch (Ctrl+Alt+W)
- [x] Expanded mode (list + page)
- [ ] Full window mode (not built, expanded mode covers it for now)
- [x] Global hotkey Ctrl+Alt+Q to show/hide
- [x] Tray icon, start with Windows, remembers size/position/open note
- [x] Opacity slider, dock to any corner

**Notes**
- [x] Home tile grid with a one-row filter carousel (scrolls sideways, never wraps)
- [x] "+" flow: pick a type, then a template
- [x] Types: Notes, To-do, Grocery, Prompt draft, Reviewer, Passwords, Websites, Schedule, Blank (Word lookup in v2)
- [x] Call notes "neotes" everywhere in the app
- [x] Built-in templates per type
- [x] Notebook page with section tabs for open notes
- [x] Plain text by default, Aa formatting bar (bold, italic, underline, strike, heading, bullets, checklist, highlight)
- [x] Typing shortcuts: `[ ]` makes a checkbox, `-` makes a bullet
- [x] Change a plain note into a checklist and back

**To-do and grocery**
- [x] Checkboxes, sub-tasks (Tab), drag to reorder
- [x] Done items move to a Done section, "3 of 7 done" progress
- [x] Uncheck all; grocery quantities and store sections

**Passwords**
- [x] One Passwords neote holds many accounts (logo, name, username, password, website, notes)
- [x] Quick-add logo row: Google, Facebook, Instagram, Netflix, Riot Games, Genshin, Other
- [x] "Which accounts do you want to add?" prompt when creating one
- [x] Show/copy buttons, clipboard clears after 30 s, search inside the neote
- [x] PIN lock and auto-lock after 5 min
- [x] Storage choice "This device only" (v1); "Synced + PIN" and "Send to phone" arrive with sync in v2
- [x] Optional password generator

**Websites**
- [x] Paste a link, title and site icon fill in automatically
- [x] Short description, #tags, grouped by tag
- [x] Read later checkbox and filter

**Schedule**
- [x] "+" > Schedule templates: Class schedule, Work shifts, Blank schedule
- [x] Name, optional start and end dates (no end date = repeats until deleted)
- [x] Add class: subject, days, start/end, room, teacher, note (Online / Face to face / custom), color
- [x] Add from the Add class button or by tapping an empty slot
- [x] Overlap warning
- [x] Week timetable view and Day view (next-class countdown, class cards)
- [x] Cancel or move one class for one day only
- [x] Link a class to its neotes (e.g. a Reviewer)
- [x] "Be notified for each class" checkbox: on = laptop notification 30 min before every class, off = no class notifications (phone notifications come in v2)

**"Not opened in a while" alert**
- [x] On open, pop-up listing neotes not opened for 15+ days (days changeable in settings)
- [x] Open them / Snooze 7 days / Don't remind for this neote
- [x] Passwords neotes add a nudge to update old passwords

**Prompt drafts**
- [x] Roomy editor (auto expands), word/character/token counts
- [x] One-click Copy (Ctrl+Shift+C), structured prompt template

**Reviewer**
- [x] `term :: answer` pairs, topic headings, exam date (use a #tag for the subject)
- [x] Hide answers toggle

**Saving and organizing**
- [x] Auto save as you type, Saved/Saving status dot, crash safe
- [x] Note history (30 days)
- [x] Search open note (Ctrl+F) and everything (Ctrl+K)
- [x] Pin, 8 colors, #tags, sort options
- [x] Trash with 10-second Undo, 30-day trash
- [x] Export to .txt and .md

**Look and feel**
- [x] Light, Dark, Follow Windows (dark by default)
- [x] Hover effects on everything you can click
- [x] Neotes mouse cursor (can be turned off in Settings)
- [x] Smooth animations (tile to page, sheet, ticks), reduced-motion support
- [x] Keyboard shortcuts (the list is in Settings, Ctrl+,)

## Version 2: phone, reminders and smart features
- [ ] Passwordless account and sync via Supabase, conflict handling (keep both)
- [ ] Android PWA install, phone layout, phone notifications
- [ ] Passwords: Synced + PIN (encrypted on the device before upload) and Send to phone (deleted from the cloud once the phone saves it)
- [x] Planner: Day view (row of days on top, hour rows with full colored blocks, No time yet tray, drag to schedule), Week view, Month view (calendar grid with dots + day list)
- [x] Classes from Schedule neotes shown in the Planner as dashed blocks behind to-dos, with a switch to hide them
- [x] Today strip on home (mini timeline of today, and the next class)
- [x] Reminders on the laptop: natural language ("tomorrow 6pm", "every monday 8am"), picker, remind before, repeats (day, weekday, week, month), snooze, missed reminders, Windows notifications with Done / Snooze / Open cards in the app (Windows toasts from Tauri have no buttons on desktop), Today view = Planner Day + Today strip
- [ ] Reminders on the phone (web push), with the phone app
- [ ] Schedule from a photo of a class list (AI, free tier)
- [x] Word lookup note: English (Free Dictionary) + Tagalog (Wiktionary) meanings with the English, "Did you mean", Ctrl+D lookup inside Neotes; words looked up offline are filled in later
- [x] Word list with tags, sort, learned flag
- [x] Flashcards and quizzes for words and Reviewer notes, exam countdown (Design 1: Notebook index cards)
- [x] Reviewer Highlighter: highlight a word (yellow), then its meaning (green), on mouse release; several meanings per word; "Make this a flashcard?" for lines like "word - meaning"; `::` lines still work
- [x] Exam dates show in the Planner (all day, opens the Reviewer)
- [x] Quick capture box (Ctrl+Alt+Space, `?word` lookup)
- [ ] Offline spelling underline

## Version 3: polish and extras
- [ ] Custom templates, prompt snippets (/), variables ({topic}), prompt library, version history
- [ ] Spaced repetition and quiz modes
- [ ] AI (free tier, button press only): Tidy up, Fix grammar, tone, summarize, list from paragraph, slang explanations, reviewer questions
- [ ] Phone home-screen widget
- [ ] CSV export of words, full backup/restore, import old .txt files
- [ ] End-to-end encryption for all neotes (passwords already get it in v2)

## Known risk
Free Tagalog dictionary sources are limited. Built with Wiktionary for now (online only); a bundled offline Tagalog-English word list and AI explanations in v3 remain fallbacks.

## 1.8.0 (2026-12-22)

- Quick capture goes to one "Quick capture" neote (as list points, or to-dos in a to-do list), with an "Add to" picker; ?word can pick which Words list.
- Password tiles show the real count; synced ones show "Locked" until opened on that device (the count is never uploaded readable).
- Neotes with the same title show a small number (1, 2, 3 by creation order) on their tiles.
- Trash button next to "+": drag a neote onto it (long press on phones); tap to open the Trash. Delete forever and Empty Trash, also removed online.
- Archive and unarchive from the ••• menu, with an Archived list. Archived neotes stay searchable; their reminders, classes and exam dates rest until unarchived.

## 1.9.0 (2026-12-22)

- Quick capture is a built-in page with its own button at the top, next to the Planner. It is never in the neotes list and cannot be renamed, archived or put in the Trash. Older "Quick capture" neotes (archived ones too) are moved into it once, and the old neotes go to the Trash.
- Each line offers "Add to a neote?", and selected text offers "Add to a neote". Added text stays, faded with the neote it went to, and can be removed from the page.
- The Planner button now shows in the small laptop window too.

## 1.9.1 (2026-12-22)

- Fixed sync failing since 1.9.0: the Quick capture page had an id the online table refuses. It now has a proper id, and the old page moves over on its own. Captures from both devices are combined.
- One neote that cannot be saved online no longer stops the others from syncing.
- The quick capture box has a handle at the top to drag it, and opens where it was left (or in the middle if that spot is off screen).

## 1.10.0 (2026-12-22)

- Phone notifications: Settings, "Notifications on this phone", Turn on. To-do reminders and class alerts (30 minutes before) come even when Neotes is closed, up to a minute late. Archived neotes stay quiet.
- How: after each sync, the laptop and phone send the next two weeks of alerts (time, to-do or class text, neote name) to the Cloudflare worker (worker/index.ts), kept in a free D1 database. A once-a-minute job sends what is due with Web Push. The private push key is a Cloudflare secret (VAPID_PRIVATE).

## 1.10.1 (2026-12-23)

- Edits to different parts of the same neote on two devices (such as a reminder time set on the laptop while the words change on the phone) are combined instead of showing "This neote was changed on two devices". Only the same part changed both ways still shows it, and both versions are kept.

## 1.11.0 (2026-12-23)

- Backup and restore in Settings. "Back up now" saves one file with every neote (Quick capture, archived, Trash); passwords stay locked with their PIN. On the laptop it asks where to save (Documents\\Neotes backups by default); on the phone it goes to Downloads.
- "Restore from a file" shows what will happen first, then brings back missing neotes. Neotes that changed since stay as they are, and the backup version is added with "(from backup)". Quick capture gets back missing lines. Restored neotes count as new changes, so sync sends them, even ones deleted for good. Restored Trash items get another 30 days.
- The laptop makes a backup every day in Documents\\Neotes backups and keeps the last 7.

## 1.12.0 (2026-12-23)

- Your own templates: "Save as template" in a neote's ••• menu (not Passwords, Words or Schedule). Saved templates show under "+" in their type, below the built-in ones, as "Your templates". The pencil button opens one to edit, rename (its title) or delete (Trash button). Templates sync and are in backups, and are never in the neotes list, search, Planner or reminders. A neote made from one starts with its title and page, to-dos unticked and no times or reminders.

## 1.13.0 (2026-12-23)

- AI help, off until turned on in Settings. The sparkle button on a neote offers Fix grammar (the highlighted text, or the whole neote) and Tidy up (plain notes only: headings, lists and to-dos). Both show a preview first: Fix grammar marks each change, with Use this or Keep mine per line, and Use all; Tidy up is used or cancelled whole. After changes go in, an Undo button shows. Works in English, Tagalog and Taglish (Cloudflare Workers AI, SEA-LION model). Needs sign-in; 10 uses a day per person, counted on the server, starting again at midnight UTC; errors are not counted; about 1,000 words per use. Passwords, Words and Schedule neotes have no AI button.

## 1.14.0 (2026-12-23)

- Copy button beside Aa on a neote: copies the title and the whole page as plain text, with checkboxes as [ ] and [x] and lists as - items. A tick shows it worked.
- Your own AI key, in Settings, AI help: Gemini (a key from aistudio.google.com) or Cloudflare (Account ID and a Workers AI API token). Kept on that device only, not synced and not in backups; passed through the Neotes server to the AI and not kept. Not counted in the 10 a day, and works without signing in.
- Gemini as the backup: when the shared Cloudflare AI is used up for the day, Neotes asks once a day before using Gemini, saying Google may keep and read the text. Still counts in the 10 a day. Off until the owner saves a Gemini key on Cloudflare: npx wrangler secret put GEMINI_KEY. Model: gemini-flash-lite-latest.

## 1.15.0 (2026-12-23)

- Make flashcards (AI help on a Reviewer): the AI finds words and meanings copied word for word from the Reviewer. Each can be kept, changed or unticked. Kept as written, they are highlighted in place like the Highlighter does; changed ones are added at the end as "word :: meaning" lines. Words that are flashcards already are left out. Undo afterwards.
- Sort with AI (Quick capture page): suggests a neote, or a new Note, for each line not added yet. Each can be changed or skipped, then Add N lines. Lines stay on the page marked as added. Undo takes the lines back out of the neotes and removes new Notes it made. The AI gets the lines and up to 60 neote titles; Passwords and Words neotes are never sent.
- On a phone the neote buttons no longer run off the screen: the kind label hides below 440px wide.

## 1.15.1 (2026-12-23)

- Sort with AI only suggests existing neotes, never new ones. Lines no neote fits are marked "No existing neote fits this", with one choice for all of them: keep them unsorted in Quick capture (the default; they stay unmarked), or put them together in one neote called Unsorted (the one there already, or made once).
- Trash tiles: Restore is an icon button like Delete forever, with its name on hover, and the buttons no longer cover the title.

## 1.15.2 (2026-12-23)

- "Delete forever?" and "Empty Trash" ask in a pop-up in the middle of the window instead of inside the tile. Keep has the focus; Escape or a tap outside keeps.
- Password neotes have a fold-out "This is how your passwords are encrypted": the word "password" scrambled live with the same PBKDF2 + AES-GCM used for saved passwords (made-up PIN), and what is and is not encrypted. Encryption stays only on password neotes, as decided.

## 1.16.0 (2026-12-24)

- First-time guide: a welcome pop-up (Start or Skip) once on each device, then a 10-step guide that dims the screen, lights up one button and shows a bubble with the step count, Back, Next, Skip and Done. Steps: + button, your neotes, filter row, Search, Today strip, Quick capture, Planner, Trash and Archive, Sync, Settings. Laptop-only shortcuts are mentioned only on the laptop.
- Mini guides, shown once the first time each part opens: inside a neote, To-do/Grocery, Reviewer, Words, Schedule, Passwords, Websites, Quick capture, Planner. Settings > Show guide replays the main guide or any mini guide.
- Search looks inside unlocked Passwords neotes: account names, usernames, websites and notes, never passwords. Nothing readable is saved for it. Locked ones get a line "Unlock it to search inside".
- Open tabs: when they do not fit, the edges fade and arrows appear; a Close all button saves first, then closes every tab.

## 1.17.0 (2026-12-24)

- Desktop widget (laptop): a small notebook page (Design 2) in its own window that rests under every other window, owned by the desktop window so Show desktop (Win+D) should leave it visible. Drag it by the dots; it remembers its spot and comes back when Neotes starts. Tabs: Today (to-dos and classes, tick boxes work on it, "N LEFT"), Words (word of the day), Classes (today, or the next one). Clicking the page opens Neotes like Ctrl+Alt+Q; "+" opens New neote. Passwords neotes are never read by it. On by default; Settings > Desktop widget turns it off.

## 1.18.0 (2026-12-24)

- Android app (src-tauri/gen/android): the phone pages as a real app. Sign in with the 6-digit email code. To-do reminders and class alerts are set on the phone itself (src/lib/androidAlerts.ts), so they come when Neotes is closed or offline; on by default, Settings > Notifications on this phone. Backups, restores and exports go through Android's file picker. Websites open in the phone's browser. Signed with a key kept in %USERPROFILE%\.neotes-android (never committed).
- Android home screen widget (NeotesWidget.kt): the notebook page with Today, Words, Classes (week timetable) and To do tabs. Ticking works on it and reaches the app the next time it opens; "+" opens New neote; tapping the page opens Neotes. Never shows Passwords neotes.
- Desktop widget: Classes is now a mini week timetable (Mon to Sat, today tinted, tap a class for its room and time), and a new To do tab lists every open to-do with its due date or neote, tickable. Tabs: Today, Words, Classes, To do.

## 1.18.1 (2026-12-24)

- Android: the Neotes icon on the launcher (adaptive, round and themed) and on alerts.
- Android: once after the main guide (finished or skipped), "Add Neotes to your home screen?" with the launcher's own add popup, or the steps where it has none. Not shown when the widget is already placed. Settings > Home screen widget > Add widget for later.
- Android widget: the lines no longer run past the page edge.

## 1.18.2 (2026-12-24)

- Fix: 1.18.1 closed at start on Android and Windows. A notification setting added to tauri.conf.json is not accepted by the notification plugin; the alert icon is now set on each alert instead. The Android widget bridge can no longer stop the app from starting.

## 1.18.3 (2026-12-25)

- Typing on the empty notebook page (the wide layout with no neote open) starts a new Blank neote and goes on in it. Clicking it, or only spaces, makes nothing.
- "Forgot your PIN?" erases only the passwords kept on this device. Passwords neotes with their own PIN (synced) stay.
- One damaged neote no longer closes the whole app: it is left out with a notice, and a page that fails shows "This neote can't be opened".
- New Schedule and synced Passwords neotes are kept even when closed at once.
- Signing in with another account asks first what to do with the neotes already on the device (add, remove from this device, or sign out). Nothing is uploaded before the answer.
- Sync gives up on a connection that hangs after 30 seconds, shows Offline and tries again.
- The daily limit of 10 AI uses is counted before the AI is asked, so many requests at once cannot pass it. Uses that got no answer are given back.
- Clicking an empty checklist line straight from the title always gives a cursor.

## 1.19.0 (2026-12-25)

- Sign out asks what happens to the neotes on this device. Remove sends any last changes online first (and refuses, saying so, if some cannot be sent), then takes every neote with an online copy off the device and forgets the account, so whoever signs in next starts clean; signing in again brings them back. Passwords saved only on this device stay, locked with the PIN, unless the unchecked "Also delete" box is ticked. Keep leaves everything here, not syncing, as before; a different account signing in later still gets the "Neotes from another account" question.

## 1.20.0 (2026-12-25)

- Admin dashboard at /admin in the web app (a link shows in Settings > Sync for the admin only): number tiles, All and Deactivated filters, search, a table on the laptop and a list on the phone, and a side panel (full screen on the phone) to deactivate, reactivate (with Undo) or remove an account after typing REMOVE. Every check runs on the server: supabase/admin.sql adds the admins list, deactivating (blocks sign-in, sync and sessions, keeps the synced neotes) and removing. No neotes, titles or PINs are ever shown.
- Signing in has an optional "Your name" box. The name is saved to the account and shows in Settings and on the admin page.
- A deactivated account sees a message in Settings instead of syncing.

## 1.21.0 (2026-12-25)

- People are told when the admin deactivates or removes their account: within a minute of syncing the app asks the server (account-status.sql), signs out on this device and shows "Your account is deactivated" or "This account was removed"; Settings keeps saying so. If the server signs the person out first, it says "You were signed out". The neotes stay on the device.
- Neotes left from a removed account are never called "still online": the "Neotes from another account" question says the account may be gone, and its Remove becomes "Delete from this device" with a warning.
- The shared AI asks Supabase on every use, so a deactivated or removed account cannot keep using it with a sign-in that is still valid.
- Signing in with a deactivated account says it is deactivated.

- Unreleased: the sign-in screen tells people to check their spam or junk folder for the code email.

## 1.21.1 (2026-12-25)

- The sign-out question checks for unsent changes once. Before, it synced without stopping while it was open.
- Signing out stops the account's reminders on that phone (web app). After Keep, signing in again brings them back. Remove also clears the person's own AI key, the words of coming reminders and flashcard progress, and on the laptop asks (unchecked) about deleting the daily backups. Backups the person saved stay.
- Deactivating someone also stops their reminders. If reminders could not be cleared, the admin page says so.
- Reminders: 10 phones for each person at most, and everyone's first due alert goes out before anyone's second.
- Limits: 2 MB for one neote and 50 MB for one account (supabase/limits.sql). Settings says when one is reached; the neotes stay on the device.
- Removing an account no longer tells other people's devices which rows were deleted (supabase/limits.sql).
- The sign-in screen says to check the spam folder.

## 1.22.0 (2026-12-27)

- Word lookup keeps up to three meanings, the common one first: Datamuse gives the order, and old or rare meanings and headings like "Surreal number" go last. The Free Dictionary still adds the sound and examples.
- Up to two synonyms and two antonyms, only ones the Free Dictionary or Datamuse give. Tagalog words (from Wiktionary) have none there.
- If the main meaning is not the one you wanted, the word card has "Make main" on the other meanings and a "Not the meaning you wanted?" list of the rest.

## 1.23.0 (2026-12-27)

- Names, games and phrases the dictionary doesn't have get a short Wikipedia summary with a "Read more on Wikipedia" link. "Raiden Genshin" finds Raiden Shogun. Phrases the dictionary knows, like "ice cream", keep the dictionary meaning and offer the Wikipedia one with "It's also on Wikipedia".
- A "Search on Google" button opens the browser with the word, big when nothing was found and small under a result. Nothing is sent to Google unless it is pressed.
- Datamuse is gone (it needs a key from February 2027). The common meaning, synonyms and antonyms now come from the Free Dictionary alone, and "Did you mean" from Wiktionary's search. If one source fails, the others still answer.

## 1.24.0 (2026-12-28, for testing; not on the website yet)

- Private Account and Open Account. After signing in, a new account chooses. In a Private Account every synced neote (title, text, type, everything) is encrypted on the device before it is uploaded, so the developer can't read the online copy. In an Open Account only what's inside Passwords neotes is encrypted, as before. Friends who already sync are asked once, and sync works as before until they choose.
- A Private Account has a recovery code (7 groups of 4), shown once, with Copy and Save as file, and checked by its last 4 characters.
- A new device is approved from a device that already has the neotes: the new one shows 6 digits, they are typed on the old one. 3 wrong tries cancel it, and "This isn't me" cancels it too. The recovery code also opens a new device.
- Without the code or a device, "Start fresh" deletes the locked online neotes (type DELETE, plus an email code) and keeps the account.
- Settings, Sync shows the account type with Change, the approved devices, and "Get a new recovery code". Switching either way needs an email code, continues by itself after a restart, and shows its progress.
- Reminders in a Private Account reach the phone encrypted; the phone opens them itself, or says "You have a reminder" if it can't.
- AI help in a Private Account asks first, since its text passes through the Neotes server.
- The admin dashboard shows each person's account type (Private, Open, Switching or Not chosen yet). It can't change it.
- A device that holds an old key never uploads readable neotes on the server's word alone: it pauses and offers "Forget the old key".
- Needs supabase/private-accounts.sql, run once. Until it is, the app syncs as before.
