# Neotes design: Tiles + Notebook

Chosen design: **Option D**, a mix of the Bright Tiles look (colorful, thick outlines, chunky buttons) and the Paper Notebook idea (section tabs and ruled pages).
Mockups: [Neotes design options canvas](https://claude.ai/artifact/NY6H1YZxuswQVQyUqFDNxK#artboard-Mix) (A, B and C are kept there for reference).
Update 2026-12-21: neo picked **Round 3, Design 2 · Notebook lists** for the home screen, passwords, planner, websites and the "not opened" alert ([mockups](https://claude.ai/artifact/NY6H1YZxuswQVQyUqFDNxK#artboard-Round3B)). The sections below include it.

**Naming:** in the app, notes are called **neotes** ("8 neotes", "New neote", "Some neotes haven't been opened..."). "Note" stays only as the name of the plain note type.

## The idea in one line
Home is a grid of colored tiles, one per note. Open a tile and it grows into a notebook page with colored section tabs across the top and the note on ruled paper.

## Screens

### 1. Home (tile grid)
- Header: `neotes.` wordmark (coral dot), Search, Widget/Floating, Expand and Hide buttons.
- **Filter carousel:** one row of chips (All, To-do, Words, Reviewer, Prompts, Passwords, Websites, Schedules, Pinned, Trash) that scrolls sideways, with a left arrow, a round right arrow and a fade on the right edge. It never wraps to a second row.
- **Today strip:** a card under the filters with a mini timeline for today (8a, 11a, 2p, 5p ticks), colored blocks for timed to-dos, a coral "now" line and "3 left". It stays at the top while the window is pinned, and tapping it opens the Planner.
- Two-column tile grid. Each tile shows its type label, title, and a 2 to 3 line preview (checklist items, word meaning, account logos, link count).
- Big coral "+" button, bottom right.
- Footer: neote count, sync cloud, theme and settings icons.

### 2. "+" flow
- Step 1: a bottom sheet "What are you making?" with colored chips per note type (same colors as tiles).
- Step 2: template cards for that type (e.g. Plain checklist, Checklist + reminders, Grocery list), each with a small preview.
- The sheet slides up; picking a type slides the templates in from the right.

### 3. Notebook page (open note)
- Top bar: Back ("All"), wordmark, Expand.
- Section tabs: every open note is a tab in its type color. The active tab joins the page (no bottom border), inactive tabs sit a little lower.
- Formatting bar (hidden by default): press **Aa** to slide it open. Buttons: Bold, Italic, Underline, Strikethrough, Heading, Bullet list, Checklist, Highlight. Active buttons fill yellow.
- Page: pale paper (#FFFBEA) with ruled lines every 32 px and a coral margin line. Title in Space Grotesk 24 px, a small "TYPE · SAVED JUST NOW" line, then the content on the lines.
- Footer: item count / word count on the left, hotkey hint on the right.

### 4. Expanded and phone
- Expanded window: tile grid becomes a left column (list of small tiles), notebook page on the right, tabs stay on top.
- Phone (Android PWA): home tile grid full width, tap opens the page full screen, "+" sits bottom center.

### 5. "Not opened in a while" pop-up
- When Neotes opens and some neotes haven't been opened for 15 days (changeable in settings), a pop-up appears over the bottom of home: black card with a coral border and a clock icon.
- Text: "Some neotes haven't been opened in a while. Want to check and update them?"
- Chips list each stale neote in its type color with its age ("My accounts · 15 days").
- Buttons: **Open them**, **Snooze 7 days**, **Don't remind** (for these neotes).
- For a Passwords neote it can add "Time to update any old passwords?"

### 6. Passwords neote (one neote, many accounts)
- Opens as a notebook tab with a lock icon on a light grey-beige page (#E8E4DA tab).
- Header line: "PASSWORDS · SYNCED + PIN · AUTO-LOCK 5 MIN" and the account count.
- **Quick-add row:** "Add:" followed by logo buttons (Google, Facebook, Instagram, Netflix, Riot Games, Genshin, + Other) in a dashed box. One tap adds a row for that account.
- Search box once the list grows.
- Account rows: logo, name, username, masked password, show (eye) and copy buttons. Copying clears the clipboard after 30 seconds.
- Logos: Simple Icons in the real app (mockups use colored letter badges).
- Auto-locks after 5 minutes; unlocking asks for the PIN.

### 7. New Passwords neote prompt
- Picking Passwords from "+" asks "Which accounts do you want to add?" with a 2-column grid of logo tiles you tick, plus "+ Other account".
- **Saved on** switch with 3 choices: **This device only** (never leaves the device), **Synced + PIN** (encrypted on the device with your PIN, so the cloud only stores unreadable data; default), **Send to phone** (uploaded locked, deleted from the cloud once the phone saves it).
- Footer: "5 accounts ready to fill in" and **Create neote**.

### 8. Planner (to-dos by time)
- Top bar: Back, "Planner" and a **Day / Week / Month** switch.
- **Day:** a row of days across the top (Mon 21 to Sun 27) with the selected day in a yellow box and coral dots for how many to-dos each day has. Below, hour rows with each timed to-do as a full colored block spanning its time, with a checkbox inside. A dashed "No time yet" tray at the bottom; drag an item onto an hour to schedule it.
- **Week:** the same day row, with each day's to-dos listed under it.
- **Month:** month name with arrows and a to-do count, a 7-column calendar grid with dots per day and the selected day in yellow. The selected day's to-dos are listed below. Tapping a day opens its Day view.

### 9. Websites neote
- Notebook tab in cyan (#7FD6E6) on a pale cyan page (#F2FBFD).
- Header line: "WEBSITES · 6 LINKS · 2 READ LATER".
- Add bar: "Paste a link, add a short note". The page title and site icon fill in automatically.
- Links grouped by tag (#tools, #games, #coding), each row showing the site icon, title or domain, a one-line description, and a **Read later** checkbox on the right.

### 10. Schedule neote (class schedules)
Approved 2026-12-22 ([combined flow mockup](https://claude.ai/artifact/NY6H1YZxuswQVQyUqFDNxK#artboard-SchedFlow)). Classes repeat the same way every week.
1. **"+" > Schedule:** pick a template (Class schedule, Work shifts, Blank schedule), name it ("1st Sem classes"), and optionally set **Starts** and **Ends** dates. With no end date it repeats every week until the schedule is deleted. Two checkboxes: **Be notified for each class (30 min before)** and **Show classes in Planner and Today strip**, both on by default and editable later in the schedule's settings.
2. **Empty timetable:** week grid (Mon to Sat, 7 AM to 4 PM by default) with a coral **Add class** button. Tapping an empty slot also adds a class with that day and time filled in (shown as a dashed orange "+" box).
3. **Add class form:** Subject, Days (chips, repeats weekly), Start and End time, Room, Teacher, Note (Face to face / Online / Custom), Color (6 swatches). If it overlaps another class, a coral warning box says which class and when, with "Save anyway or change the time".
4. **Week timetable:** colored blocks per class with short codes (BIO, MATH) and start time, today's column highlighted yellow, a coral "now" line, and a color legend at the bottom. A Week / Day switch sits in the top bar.
5. **Day view:** the row of days on top, a "Next: Purposive Comm in 25 min" card, then today's classes as colored cards (time, subject, room, teacher, Online / Face to face pill, linked neotes such as a Reviewer). Today-only changes show as a yellow strip on the card ("Today only: moved to Rm 210"). Tapping a class offers Cancel this day, Move this day (time and room, that day only), Edit every week and its linked neotes.
6. **In the Planner and Today strip:** classes appear as lighter, striped, dashed-border blocks behind the solid to-do blocks (tapping there still adds a to-do), with a **Classes** switch to hide them. In the Week and Day lists classes sit between to-dos by time. The Today strip shows "Next class 9:00".

Schedule type color: orange #FFB86B (tile, tab, chip). Each class keeps its own color.

### 11. Word lookup and study (Design 1: Notebook index cards)
Approved 2026-12-22 ([mockup](https://claude.ai/artifact/NY6H1YZxuswQVQyUqFDNxK#page-study)). Everything is a lined index card: a red line under the label, pale blue lines below.
1. **Words neote ("Words I found"):** a lookup box at the top; the result is a big index card (word, sound, part of speech, ENGLISH or TAGALOG pill, meaning, with "English:" for Tagalog words, an example, "Saved to Word list"). A misspelling shows "Did you mean" chips and "Save it and write the meaning myself". Below, the word list with tag chips, Hide learned and a Newest / A to Z sort; a row opens to edit the meaning, tags, Learned or remove it. A sticky footer holds **Study N words** and **Quiz**.
2. **Ctrl+D:** looks up the selected words in a sheet and saves the word to the newest Words neote.
3. **Flashcards:** one card at a time; tap or Space flips it; **Again** (1) sends it to the end, **Got it** (2) moves on. The end card says who needed another go and offers Again with missed, Take the quiz, Done.
4. **Quiz:** "What does this mean?", four lettered choices taken from the other answers (keys 1 to 4), green right and coral wrong, then a results card with a score ring, YOU MISSED, progress and Retry missed.
6. **Reviewer Highlighter** (neo's idea, 2026-12-22, built without a mockup): a Highlighter button turns the cursor into a yellow marker with the note "Highlight a word". Dragging over a word turns it yellow on release (partial words stretch to the whole word); the marker turns green, "Now highlight the meaning of ...", and the meaning turns green. "+ Another meaning" adds more; with the Highlighter on, clicking a yellow word adds a meaning later. Hover lights up a word's meanings; clicking a highlight opens Add a meaning, Change this meaning, Remove. Hide answers also covers green meanings. Lines like "Photosynthesis - how plants make food" (also ":", "is", "means", "=") get a "Make this a flashcard?" button on the cursor's line, and the bar offers "Make N flashcards?". Flashcards list every meaning; a quiz never uses another meaning of the same word as a wrong choice.
5. **Reviewer neotes:** Flashcards and Quiz buttons, and a green exam banner ("Exam in 5 days · Sun, Dec 27 · 4 to review") once an exam date is set.

Words type color: blue #9CC9FF.

## Colors

| Role | Light theme | Dark theme |
|---|---|---|
| Desktop page background | #F1EEE6 | #17161A |
| Panel / card surface | #FFFFFF | #222126 |
| Ink (text, outlines, shadows) | #111111 | #F4F1EA (outlines) / #000 (shadows) |
| Notebook paper | #FFFBEA | #2A2822 |
| Ruled lines | #EADFB8 | #3D3A30 |
| Accent (+ button, logo dot, margin line) | #FF6B4A | #FF7D5E |

Note type colors (same everywhere: tile, tab, chip):

| Type | Color |
|---|---|
| To-do / Grocery | Yellow #FFD43B |
| Word lookup | Blue #9CC9FF |
| Reviewer | Green #8CE0B8 |
| Prompt draft | Coral #FF9C85 |
| Notes | Lilac #C9B6FF |
| Passwords | Grey-beige #E8E4DA |
| Websites | Cyan #7FD6E6 |
| Schedule | Orange #FFB86B |
| Blank | White #FFFFFF |

In dark theme the type colors stay the same on tiles and tabs (with dark text on them), so the app still feels bright.
All text on colored tiles is #111, which passes contrast on every type color.

## Type
- Headings, logo, tile titles: **Space Grotesk** 700.
- Body, notes, buttons: **DM Sans** 400 / 500 / 700.
- Optional monospace for prompts: **JetBrains Mono**.
- Sizes: page title 24, tile title 16, body 16 (line height 32 on ruled pages), labels 11 to 13 uppercase.

## Shapes
- Outlines: 2 px on tiles, chips and buttons; 2.5 px on the main panel.
- Hard offset shadow (no blur): panel 8px 8px, buttons 4px 4px, in ink color.
- Radius: panel 18, tiles 14, buttons 10, chips and pills fully round, checkboxes 5.
- Touch targets at least 36 px on desktop, 44 px on phone.

## Motion (Motion for React)
- Tile to page: shared-layout animation, the tile grows into the page (about 300 ms spring).
- "+" sheet: slides up with a little overshoot; template cards stagger in.
- Checkbox tick: box fills with a quick pop (scale 0.8 to 1.1 to 1), item strikes through, then slides to Done.
- Formatting bar: slides down from under the tabs (150 ms).
- Tabs: switching tabs slides the page sideways like turning a page.
- Window expand: panel resizes smoothly, list column fades in.
- Pressed buttons drop onto their shadow (translate 2px 2px, shadow shrinks).
- Respect Windows "reduce motion": switch to simple fades.

## Icons
Simple stroke icons (Lucide), 2.4 px stroke, ink color. No emoji in the UI.
