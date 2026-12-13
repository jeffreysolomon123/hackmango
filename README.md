# HackMango

Your hackathon project, from idea to demo. HackMango reads the hackathon rules, finds a problem worth building, plans it, builds it with the coding agent you already use (Claude Code, Codex or Antigravity) and drafts the pitch. It runs on your machine; there is no account and no server of its own.

## Install and run

Needs Node 20 or newer and one coding agent, installed and logged in.

```bash
npm i -g hackmango      # once
cd my-hack
hackmango               # opens http://127.0.0.1:4747 in your browser
```

- `hackmango ./some-folder` opens another folder. Started from your home folder, it asks for one in the browser.
- If HackMango is already running, `hackmango` hands it the folder instead of starting a second copy.
- `--port <n>`, `--no-open`, `--mock` (canned agent output, no tokens used), `--help`.
- Without installing: `npx hackmango`. To update: `npm i -g hackmango@latest`.

Settings (recent projects, the agent, model tiers) live in `~/.hackmango/config.json`; the first run copies an older `~/.hackmate` across. Everything a project makes lives in that project's `.hackmango/` folder (a project from before the rename has its `.hackmate/` moved there when it opens). Project folders must be inside your home folder.

## Develop

```bash
npm install
npm run dev        # UI on http://localhost:5173 (Vite), API on 127.0.0.1:3001
npm run dev:mock   # the same with the mock agent
npm test
```

To try the command from source: `npm run build`, then `npm start` (or `node bin/hackmango.js`) in any folder.

### How the command is put together

- `bin/hackmango.js`: the entry npm links as `hackmango`. Checks the Node version, then loads the bundle.
- `server/cli.ts`: arguments, the agent check, picking the folder, finding a running copy (`GET /api/health`), opening the browser.
- `server/start.ts`: starts the server; shared with the dev entry `server/index.ts`.
- `npm run build` runs `tsc -b`, `vite build` (the UI into `dist/`) and `scripts/build-cli.mjs` (the server and command into one file, `dist-server/hackmango.js`, with every dependency inlined). The server serves `dist/` on its own port, so the published package has no runtime dependencies.

### Publishing

```bash
npm login
npm publish        # prepublishOnly runs the build
```

Check what will ship with `npm pack --dry-run`.

## Routes

| Route | Page |
| --- | --- |
| `/` | Home: chat with Mango |
| `/intake` | Details: the hackathon's rules, criteria, prizes and deadline |
| `/finder` | Idea: problems worth building, ranked |
| `/blueprint` | Plan: the blueprint (`BLUEPRINT.md`) |
| `/build` | Build: the coding agent works through the tasks |
| `/demo-deck` | Deck: slides and a timed demo script |
| `/settings` | Agent, models, access level, folder |
| `/styleguide` | Tokens and components |

## Design

- `docs/design-concept.md`: personality, timing-sheet metaphor, signature elements, never-list
- `docs/design-principles.md`: what the reference screenshots do well, and the rules HackMango follows
- Tokens live in `src/index.css`; components in `src/components/ui/`

## License

MIT. See [LICENSE](LICENSE).
