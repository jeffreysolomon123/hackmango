# Contributing to HackMango

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for something

Open an [issue](https://github.com/jeffreysolomon123/hackmango/issues/new/choose). For a bug, include your OS, Node version (`node -v`), HackMango version (`hackmango --version`), which agent you use, and what you did, what you expected and what happened. The terminal output from `hackmango` helps a lot.

Security problems: please don't open a public issue; see [SECURITY.md](SECURITY.md).

## Setting up

You need Node 20 or newer. A coding agent (Claude Code, Codex or Antigravity) is only needed to try real runs; the mock agent covers everything else.

```bash
git clone https://github.com/jeffreysolomon123/hackmango.git
cd hackmango
npm install
npm run dev:mock   # UI on http://localhost:5173, API on 127.0.0.1:3001, canned agent output
```

`npm run dev` does the same with your real agent. To try the `hackmango` command itself: `npm run build`, then `npm start` in any folder.

## Before you open a pull request

```bash
npm run lint
npm test
npm run build
```

CI runs the same on Linux and Windows with Node 20 and 22.

- Keep a pull request to one change, and say in its description what it changes and why.
- Add or update tests for behaviour you change. Server tests start the real app on a random port with an isolated home folder (`server/test-utils.ts`) and the mock agent; follow those.
- UI text: short, plain sentences. Say what happens, not how clever it is.
- Nothing a project makes goes outside its `.hackmango/` folder (and `BLUEPRINT.md`); settings go in `~/.hackmango/`.

## Where things are

| | |
| --- | --- |
| `src/` | The React UI. One folder per step under `src/pages/`. |
| `server/` | The local Express server. Each step is a service in its own folder; `routes/` holds the HTTP API. |
| `server/agents/` | Adapters for Claude Code, Codex and Antigravity, and the mock. |
| `shared/` | Schemas used by both the UI and the server. |
| `server/cli.ts`, `bin/` | The `hackmango` command. |
| `scripts/build-cli.mjs` | Bundles the server and command into `dist-server/hackmango.js`. |

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
