# hackmate

A local hackathon co-pilot. Connect your installed coding agent (Claude Code or Codex), open a project folder, and work through the pipeline: intake, problem mining, strategy, build plan, demo, judging, submission.

**Status:** UI with dummy data (`src/mock/`). Only Chat is wired to a real agent.

## Run

```bash
npm install
npm run dev
```

Opens the web app on http://localhost:5173 and the local agent bridge on port 3001.
Chat needs `claude` (or `codex`) installed and logged in.

## Routes

| Route | Page |
| --- | --- |
| `/` | Overview |
| `/chat` | Chat with the real agent (bridge in `server/index.ts`) |
| `/intake` · `/problem-miner` · `/strategist` · `/build-plan` · `/demo-deck` · `/judge` · `/submission` | Pipeline modules (dummy data) |
| `/settings` | Agent, model, access level, folder |
| `/styleguide` | Tokens, components, signature elements, accent lab |
| `/classic` | The original single-page chat app |

Add `?state=loading` or `?state=empty` to any pipeline page to see its skeleton or empty state.

## Design

- `docs/design-concept.md`: personality, timing-sheet metaphor, signature elements, never-list
- `docs/design-principles.md`: what the reference screenshots do well, and the rules hackmate follows
- Tokens live in `src/index.css`; components in `src/components/ui/`
