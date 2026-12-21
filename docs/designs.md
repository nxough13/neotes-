# Neotes design: Tiles + Notebook

Chosen design: **Option D**, a mix of the Bright Tiles look (colorful, thick outlines, chunky buttons) and the Paper Notebook idea (section tabs and ruled pages).
Mockups: [Neotes design options canvas](https://claude.ai/artifact/NY6H1YZxuswQVQyUqFDNxK#artboard-Mix) (A, B and C are kept there for reference).

## The idea in one line
Home is a grid of colored tiles, one per note. Open a tile and it grows into a notebook page with colored section tabs across the top and the note on ruled paper.

## Screens

### 1. Home (tile grid)
- Header: `neotes.` wordmark (coral dot), Search and Pin/Float buttons.
- Filter chips: All, To-do, Words, Reviewer, Prompts, Pinned.
- Two-column tile grid. Each tile shows its type label, title, and a 2 to 3 line preview (checklist items, word meaning, card count, reminder chip).
- Big coral "+" button, bottom right.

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
