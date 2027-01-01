<div align="center">

<img src="docs/images/hackmango-icon.png" width="96" height="96" alt="HackMango mascot: a mango wearing headphones" />

# HackMango

**Build your hackathon project. From idea to demo.**

HackMango reads the hackathon rules, finds a problem worth building, plans it, builds it<br />
with the coding agent you already use, and drafts the pitch. All on your own machine.

[![npm](https://img.shields.io/npm/v/hackmango?color=fe9e15&label=npm)](https://www.npmjs.com/package/hackmango)
[![License: MIT](https://img.shields.io/badge/license-MIT-fe9e15)](LICENSE)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-fe9e15)](https://nodejs.org)

```bash
npm i -g hackmango
```

</div>

<img src="docs/images/plan.webp" alt="HackMango's Plan step: the FloodAlerts blueprint with its system diagram and stack" />

## Quick start

You need **Node 20 or newer** and one coding agent, installed and logged in: **Claude Code**, **Codex** or **Antigravity**.

```bash
npm i -g hackmango   # once
cd my-hack           # your project folder (an empty one is fine)
hackmango            # opens http://127.0.0.1:4747 in your browser
```

Paste the hackathon page, or just tell Mango about it, and work through the five steps. Run `hackmango` in the same folder later to pick up where you left off.

No account and no API key: HackMango works through your agent's own login.

## The five steps

| | |
| --- | --- |
| <img src="docs/images/details.webp" width="420" alt="Details step" /> | **01 · Details: paste the page, get the rules.**<br />HackMango reads the hackathon page once: the deadline, judging criteria and their weights, prizes, sponsors and what to submit. You check it, and every later step works from it. |
| <img src="docs/images/idea.webp" width="420" alt="Idea step" /> | **02 · Idea: three problems worth building, best first.**<br />One recommended problem and two alternatives, each backed by real complaints, sponsor gaps and past projects, checked for novelty and ranked in a judged tournament. Talk any of them through and rework it. |
| <img src="docs/images/plan.webp" width="420" alt="Plan step" /> | **03 · Plan: a blueprint your agent can follow.**<br />How you win, what you build and what you skip: an architecture diagram, the stack and milestones you can demo, split into tasks. Saved as `BLUEPRINT.md` in your repo. |
| <img src="docs/images/build.webp" width="420" alt="Build step" /> | **04 · Build: your coding agent builds it, task by task.**<br />Watch it work through the plan in your project folder: every file it writes and every test it runs. It stops at each milestone; pause it, or leave it a note for the next task. |
| <img src="docs/images/deck.webp" width="420" alt="Deck step" /> | **05 · Deck: a pitch that fits the time limit.**<br />Slides and a demo script, drafted from your plan, in an editor that times every line. Edit it by hand or by chat, present full screen, or export a PDF. |

Skip any step you have already done, or do it by chatting with Mango.

## Or just talk to Mango

<img src="docs/images/chat.webp" alt="Mango on the Home page, turning hackathon details told in chat into a card" />

Mango knows your project folder and HackMango itself. Ask about your code or what to build next, or tell it your hackathon in plain words ("We're at CivicHack, deadline Monday 11pm"). It turns the conversation into details you save in one click.

## Usage

```
hackmango [folder] [options]
```

| | |
| --- | --- |
| `hackmango` | Open the current folder. |
| `hackmango ./my-hack` | Open another folder. |
| `--port <n>` | Port for the local app (default `4747`; the next free one if it is taken). |
| `--no-open` | Don't open the browser. |
| `--mock` | Canned agent output, no tokens used. Good for a first look or a demo. |
| `-v`, `--version` · `-h`, `--help` | |

- Started from your home folder, HackMango asks for a project folder in the browser.
- If HackMango is already running, `hackmango` hands it the folder instead of starting a second copy.
- Without installing: `npx hackmango`. To update: `npm i -g hackmango@latest`.

## Where things live

| | |
| --- | --- |
| `<project>/.hackmango/` | Everything HackMango makes for a project: the hackathon details, ideas, blueprint, build log and deck. |
| `<project>/BLUEPRINT.md` | The plan, for you and your agent. |
| `~/.hackmango/config.json` | App settings: recent projects, the agent and its models. |

HackMango has no server of its own. It runs on `127.0.0.1` and only accepts requests from your machine; your agent talks to its own service as it normally would. In the browser you can pick folders inside your home folder; to use one anywhere else, run `hackmango` in it.

## Troubleshooting

- **"No coding agent found"**: install one and log in once by running it in a terminal (`claude` or `codex`). Or try `hackmango --mock`.
- **The agent is installed but not logged in**: run it once in a terminal to log in, then start HackMango again.
- **Your project is on another drive or outside your home folder**: run `hackmango` in that folder. The browser's folder picker only reaches folders inside your home folder, plus recent projects.
- **A port is in use**: HackMango moves to the next free port, or pass `--port <n>`.

## Development

```bash
git clone https://github.com/jeffreysolomon123/hackmango.git
cd hackmango
npm install
npm run dev        # UI on http://localhost:5173, API on 127.0.0.1:3001
npm run dev:mock   # the same with the mock agent
npm test
npm run lint
```

To run the `hackmango` command from source: `npm run build`, then `npm start` in any folder.

<details>
<summary><b>How it is put together</b></summary>

<br />

- **UI**: React and Vite (`src/`). Pages: Home (`/`), Details (`/intake`), Idea (`/finder`), Plan (`/blueprint`), Build (`/build`), Deck (`/demo-deck`), Settings.
- **Server**: Express (`server/`), bound to `127.0.0.1`. Each step is a service that runs the agent CLI and streams its progress to the UI.
- **Agents**: adapters for Claude Code, Codex and Antigravity, plus a mock (`server/agents/`).
- **Shared**: schemas used by both sides (`shared/`).
- **The command**: `bin/hackmango.js` checks the Node version and loads `dist-server/hackmango.js`, built from `server/cli.ts`. It checks the agent, picks the folder, finds a running copy through `GET /api/health`, and opens the browser.
- **Build**: `npm run build` runs `tsc -b`, `vite build` (the UI into `dist/`) and `scripts/build-cli.mjs`, which bundles the server and the command into one file with every dependency inlined. The server serves `dist/` on its own port, so the published package has no runtime dependencies.

</details>

<details>
<summary><b>Publishing</b></summary>

<br />

```bash
npm pack --dry-run   # what will ship
npm publish          # prepublishOnly runs the build
```

</details>

## Contributing

Issues and pull requests are welcome. Please run `npm test` and `npm run lint` before opening a pull request.

## License

[MIT](LICENSE) © Jeffrey Solomon
