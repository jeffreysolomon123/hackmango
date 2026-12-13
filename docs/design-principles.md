# hackmate — design principles

Extracted from reference screenshots of Linear, Vercel, Raycast and Resend (not kept in the repo).
This is a list of *principles*, not a mood board. Nothing here is to be reproduced:
no layouts 1:1, no logos, no copy, no illustrations, no exact colour values.

---

## What each reference does well

### Linear — marketing hero (174703)
1. **Two-tone headline hierarchy.** One heavy, very large line carries the message; the subline is a full step smaller *and* a full step dimmer. Size and contrast do the work together, so nothing else on screen needs emphasis.
2. **Left-aligned, asymmetric composition.** The headline sits on a left column while a secondary link floats far right on the same baseline — the empty middle is deliberate tension, not filler.
3. **Product UI as the proof.** The sidebar inside the embedded app uses ~13px medium labels, quiet section headers ("Workspace ▾") and 16px line icons with identical stroke — dense, but every row has the same rhythm.

### Linear — feature row (174717)
1. **Lead sentence in bright text, continuation in grey.** One paragraph, two contrast levels; it reads as title + body without a second element.
2. **Hairline column dividers instead of cards.** Three features are separated only by 1px vertical rules; no backgrounds, no shadows.
3. **Tiny monospace figure labels ("FIG 0.1").** Metadata gets its own voice — small, mono, very low contrast — and is never confused with content.

### Linear — nav dropdown (174731)
1. **Title + one-line description pairs** in two weights/contrasts, laid out in columns separated by hairlines.
2. **The active nav item gets a subtle filled capsule**, everything else is plain text. State is shown by one change, not three.
3. **Third column is a plain list without descriptions** — mixing densities inside one panel is fine when the grouping is clear.

### Vercel — hero (174751)
1. **Extreme negative space on one side.** A small, quiet text block anchors bottom-left while the headline and product shot occupy the right; weight is unbalanced on purpose.
2. **Tight tracking on large type.** Headline letter-spacing is pulled in noticeably, which makes it feel engineered rather than default.
3. **Button hierarchy by fill only.** One solid light button, two outlined buttons; same size, same radius — only the fill says which is primary.

### Vercel — footer sitemap (174800)
1. **Strict column grid with bold group headers and regular-weight links** — 2 weights, 1 size, perfect vertical rhythm.
2. **Small "New" chips used sparingly**, never more than once per row, and visually quieter than the text they annotate.
3. **System status as a coloured dot + uppercase mono text** at the very bottom — status is a tiny signal, not a banner.

### Vercel — login (174808)
1. **One primary (light filled) action, everything else outlined** at identical width — instant reading order.
2. **A single hairline divides the two groups of actions**; no "or" label is needed.
3. **The only coloured text on the page is the secondary link**, so the eye finds it without any other decoration.

### Raycast — hero (174825)
1. **One bold visual idea per screen.** Everything else is neutral so the single saturated element reads as the brand.
2. **Install metadata in small mono, centred under the CTA** — technical detail styled as a footnote, not marketing copy.
3. **Nav container with a hairline border and slightly raised surface** — elevation via border and fill, not shadow.

### Raycast — extensions carousel (174836)
1. **Segmented control for categories** (one filled segment, rest plain) — compact and obvious.
2. **Every card shares an identical header structure** (icon, title, chevron button) so varied artwork underneath still feels systematic.
3. **Copy is short and concrete** ("Create, search and modify your issues without leaving your keyboard.") — no adjectives doing heavy lifting.
   *Not adopted:* the coloured, glowing card backgrounds — they conflict with hackmate's banned list.

### Raycast — login (174850)
1. **Inputs are slightly lighter than the canvas with a hairline border**, so the field is visible without a heavy outline.
2. **Disabled/secondary primary button uses a light-grey fill**, keeping contrast without shouting.
3. **Provider buttons are equal-sized squares in one row** — repetition makes a group legible.

### Resend — feature section (174919)
1. **Big light-weight numerals ("98%") with small uppercase labels above them** — the number is the focal point, the label explains it.
2. **Status rows: small coloured dot + label left, tabular number right** — colour is a dot, never a background.
3. **Panels cropped by their container** — showing a fragment of real UI is more convincing than a whole fake screenshot.
   *Not adopted:* the soft green glow inside panels.

### Resend — login (174926)
1. **Form controls with generous height and a subtle inner border**; the empty-state primary button is visibly disabled until valid.
2. **Back link as a small chevron + word in the top-left** — navigation affordance without chrome.
3. **Legal copy smallest and dimmest on the page**, with underlines only where it's a link.

### Resend — features menu (174936)
1. **Two text columns plus preview tiles** — the tiles carry tiny line-drawn data hints instead of icons.
2. **Menu items are plain text with no icons**; spacing alone groups them.
3. **The whole menu is one surface with one hairline border** and a single radius.

### Resend — company menu (174943)
1. **A chart is used as illustration** — data drawn with thin lines in neutral grey, no colour.
2. **Asymmetric two-part panel** (short list left, larger visual right).
3. **Label inside the visual sits top-left in small medium-weight text** — consistent placement across tiles.

### Resend — footer (174952)
1. **Oversized wordmark cropped by a horizontal rule** — scale contrast as decoration that still says *who*. (hackmate will not copy this; noted as an example of extreme scale contrast.)
2. **Status pill: dot + short sentence** in a quiet capsule.
3. **Five link columns with one header weight and generous, even row spacing.**

---

## Principles extracted

**Layout structure.** Content is left-aligned and asymmetric. Columns are separated by hairlines more often than by boxes. One region per screen gets weight; the rest is quiet.

**Spacing rhythm.** A strict small base unit. Dense inside groups (rows ~28–32px), generous between groups (40–64px). The contrast between those two is what creates grouping — not borders.

**Information density.** High in lists and sidebars (13px labels, tight rows), low around the focal number or headline. Never medium-everywhere.

**Type hierarchy.** Two or three sizes per region. Hierarchy is size *and* contrast together: bright large heading, grey small body. Large type has tightened tracking. Metadata has its own voice (small, mono or uppercase, very dim).

**Colour and contrast.** Neutral near-black canvas, white-ish text at 2–3 contrast levels. Saturated colour appears in at most one place per screen. Status is a dot, not a background.

**Borders and elevation.** 1px low-contrast borders separate surfaces; elevation is a slightly lighter fill plus a border. Shadows only on floating layers (menus, dialogs).

**States and hover.** One property changes per state (fill *or* border *or* text colour), quickly. Active nav = subtle filled capsule. Disabled = lower contrast, same shape.

**Navigation.** Grouped lists with quiet group labels, consistent icon size and stroke, and one clear active item.

---

## Five rules hackmate will follow

1. **One focal point per page.** Each page has exactly one element set at `display` or `xl` size or in the accent colour; everything else is `base` or smaller and neutral.
2. **Hairlines, not boxes.** Separate regions with 1px `--color-line` borders and spacing. A filled card is only used when the content is a self-contained object (a problem, a slide, a dialog).
3. **Colour is a signal.** The accent marks only the active state, the primary action and the single most important number on a page. Status colours appear only as 6px dots or text colour.
4. **Numbers are first-class.** Every number, score and timer uses tabular figures; the key figure on a page is large, heavy and tightly tracked, and its label is small and dim.
5. **Metadata has its own voice.** Paths, commands, IDs and timestamps are monospace, `xs`, `--color-fg-3`; they never compete with content.
