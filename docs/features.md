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
- Theme: dark by default.
- Design: Tiles + Notebook (see designs.md).

## Version 1: a better Notepad on the laptop
**Window**
- [x] Small panel docked lower-right (about 400 x 560), Widget mode by default
- [x] Floating/Widget switch (Ctrl+Alt+W)
- [ ] Expanded mode (list + page) and full window mode
- [x] Global hotkey Ctrl+Alt+Q to show/hide
- [ ] Tray icon, start with Windows, remembers size/position/open note
- [ ] Opacity slider, dock to any corner

**Notes**
- [x] Home tile grid with filter chips
- [x] "+" flow: pick a type, then a template
- [x] Types: Notes, To-do, Grocery, Prompt draft, Reviewer, Blank (Word lookup in v2)
- [x] Built-in templates per type
- [x] Notebook page with section tabs for open notes
- [x] Plain text by default, Aa formatting bar (bold, italic, underline, strike, heading, bullets, checklist, highlight)
- [x] Typing shortcuts: `[ ]` makes a checkbox, `-` makes a bullet
- [x] Change a plain note into a checklist and back

**To-do and grocery**
- [x] Checkboxes, sub-tasks (Tab), drag to reorder
- [x] Done items move to a Done section, "3 of 7 done" progress
- [x] Uncheck all; grocery quantities and store sections

**Prompt drafts**
- [x] Roomy editor (auto expands), word/character/token counts
- [x] One-click Copy (Ctrl+Shift+C), structured prompt template

**Reviewer**
- [x] `term :: answer` pairs, topic headings, exam date (subject tag comes with #tags in Phase 4)
- [x] Hide answers toggle

**Saving and organizing**
- [x] Auto save as you type, Saved/Saving status dot, crash safe
- [ ] Note history (30 days)
- [ ] Search open note (Ctrl+F) and everything (Ctrl+K)
- [ ] Pin, 8 colors, #tags, sort options
- [ ] Trash with 10-second Undo, 30-day trash
- [ ] Export to .txt and .md

**Look and feel**
- [ ] Light, Dark, Follow system (dark by default; light/dark button done, Follow system in Phase 4)
- [ ] Smooth animations (tile to page, sheet, ticks), reduced-motion support
- [ ] Keyboard shortcuts for everything

## Version 2: phone, reminders and smart features
- [ ] Passwordless account and sync via Supabase, conflict handling (keep both)
- [ ] Android PWA install, phone layout, phone notifications
- [ ] Reminders: natural language ("tomorrow 6pm"), picker, repeats, snooze, Today view, missed reminders
- [ ] Word lookup note: English + Tagalog meanings, translation, "Did you mean", Ctrl+D lookup anywhere
- [ ] Word list with tags, sort, learned flag
- [ ] Flashcards and quizzes for words and Reviewer notes, exam countdown
- [ ] Quick capture box (Ctrl+Alt+Space, `?word` lookup)
- [ ] Offline spelling underline

## Version 3: polish and extras
- [ ] Custom templates, prompt snippets (/), variables ({topic}), prompt library, version history
- [ ] Spaced repetition and quiz modes
- [ ] AI (free tier, button press only): Tidy up, Fix grammar, tone, summarize, list from paragraph, slang explanations, reviewer questions
- [ ] Phone home-screen widget
- [ ] CSV export of words, full backup/restore, import old .txt files
- [ ] End-to-end encryption

## Known risk
Free Tagalog dictionary sources are limited. Fallback: a bundled offline Tagalog-English word list, then AI explanations in v3.
