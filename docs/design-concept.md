# hackmate — design concept

## 1. Personality

**hackmate is the calm, sharp co-pilot who keeps the clock, the plan and the rubric in view while you build under pressure for 24–48 hours.**

Three adjectives guide every decision:

- **calm**: neutral surfaces, no alarms. Urgency comes from the numbers, not from colour or motion.
- **exact**: tabular figures, a strict 4px grid, measured values instead of vague labels ("31h 12m", not "plenty of time").
- **decisive**: every screen points at one next action. Options are ranked, not just listed.

## 2. Visual metaphor: the timing sheet

hackmate is built like a **race timing sheet**: a printed or on-screen grid where every row is measured against the clock and split into sectors.
A hackathon is a timed race against a fixed deadline, and a timing sheet's virtues (dense rows, tabular numerals, sectors, one highlighted best time) are exactly the qualities a co-pilot needs.

How the metaphor shows up:

- Rows and hairline rules instead of floating cards.
- Scores split into segments, like sector times.
- The clock is always visible and measured in hours.
- One highlighted value per sheet: the accent is the "best time" colour.

## 3. Signature elements

All three carry real information and are used the same way everywhere.

### A. The hours ruler
A full-width strip under the top bar with one tick per hour of the hackathon (48 ticks for a 48h event).
Elapsed hours are drawn solid, remaining hours faint, milestones (checkpoint, code freeze, submit) labelled below the axis, and a single accent "now" line.
It answers "where are we in the race" at a glance, on every page.

### B. Pipeline status icons
In the sidebar each of the seven pipeline modules uses its status as its icon, so the list reads as progress without extra chrome.
- done: solid neutral node with a check
- current: accent ring
- locked: hollow dashed node, dimmer label

The sidebar sits flush on the canvas with no border; the content lives in a raised, rounded panel beside it. Collapsing animates width and fades the labels; the icons never move, so the collapsed sidebar is still a full progress list.

### C. Sector bars and race numerals
Scores are never a smooth progress bar. They are drawn as **10 sectors** (segments) with a tabular numeral on the right.
The page's key figure (countdown, overall score) is set very large (56px, weight 900, tracking −0.02em) and eases into place on load.
Sector bars are neutral by default; only the page's single most important score uses the accent.

## 4. hackmate will NEVER

1. Use purple, indigo or blue-violet, or any gradient, on surfaces or text. (Two exceptions, both neutral and faint: the canvas wash `--sidebar-gradient`, max 6% white, and the content panel's top-left glow `--panel-glow`, max 5.5% white. Finder finalist cards (`.glow-card`) also get a faint coloured corner glow on their border, green / amber / teal, so the three statements are told apart at a glance.)
2. Put a glow, blur, glassmorphism or backdrop-blur on anything.
3. Open a page with a row of identical stat cards.
4. Put an icon inside a coloured square on list items.
5. Use a pill badge where a dot or plain text will do.
6. Centre a hero layout inside the app, or use emoji, sparkle or magic-wand icons.
7. Add decorative blobs, orbs, noise textures or anything that doesn't carry information.
8. Use bounce, parallax or looping animation. The one exception is the busy spinner while real work is running.
