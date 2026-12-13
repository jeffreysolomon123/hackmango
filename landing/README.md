# HackMango landing page

A static, dark-only landing page for HackMango. Plain HTML, CSS and a little JS,
so it can be lifted into its own React project later.

```
landing/
  index.html            the page (sections: hero, agents, statement + figures,
                        how it works, Mango chat, features, get started, FAQ, CTA)
  styles.css            design tokens on :root (the app's dark palette), then
                        one block per section
  main.js               sticky nav, mobile menu, reveal on scroll, copy button
  assets/
    fonts/              Manrope (variable), from @fontsource-variable/manrope
    screens/*.webp      app screenshots; *-main.webp are cropped to the main area
    hackmango-icon.png  favicon
```

Open `index.html` directly in a browser, or serve the folder:
`python -m http.server 5190` and visit http://127.0.0.1:5190.

## Design

Follows the app's own rules: warm near-black background, mango (#FE9E15) for the
one primary action per section with dark brown text on it, leaf green for
success, Manrope, 8/12/16 px radii, hairline borders. The mascot is inlined once
as an SVG `<symbol>`; the closing one is inlined in full so its leaf and
headphones animate like in the app. Motion is off under `prefers-reduced-motion`.

## Screenshots

Taken from a second, isolated HackMango instance running the mock agent (no
tokens used) with a demo project, "FloodAlerts" for "CivicHack 2026", taken
through every step. Captured with Playwright at 2× scale in dark theme, then
converted to WebP. The hero (`hero.webp`) is the full app at 1280×800; the step
shots are a compact 1040×700 window with the sidebar collapsed, so the UI reads
at near real size inside the frames (all the same 3:2 shape). The Home chat was
seeded with a sample conversation.

## Porting to React

Each `<section>` maps to a component; the tokens in `:root` map to a Tailwind
`@theme` or CSS module variables. `main.js` becomes an `IntersectionObserver`
hook for `.reveal` and a little nav state.
