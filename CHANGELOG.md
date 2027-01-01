# Changelog

## Unreleased

- **Edit the deck by chat.** "Ask the coach" is now "Chat": ask for a change and it is made in the deck straight away, with an Undo. It knows which slide you have open.
- **Fixed: text typed on a slide was lost** when you clicked an empty part of the slide.

## 0.1.1

- **A welcome screen after install.** `npm i -g hackmango` shows the mango and how to start a project. It shows only for global installs in a terminal, never in CI, and it never fails the install.
- `hackmango` starts with a smaller mango header.

## 0.1.0

The first release.

- **The `hackmango` command.** Run it in a project folder: it checks Node and your coding agent, starts the app on `127.0.0.1:4747` and opens your browser. A second run hands its folder to the copy already running. Options: `--port`, `--no-open`, `--mock`.
- **Details:** paste the hackathon page or describe it; HackMango pulls out the deadline, judging criteria and weights, prizes and what to submit.
- **Idea:** three problems worth building, each with evidence and a novelty check, ranked in a judged tournament; talk any of them through.
- **Plan:** a blueprint with an architecture diagram, stack and milestones, saved as `BLUEPRINT.md`.
- **Build:** your coding agent works through the tasks in your project, with a live feed of files and tests.
- **Deck:** slides and a timed demo script, a coach, full-screen presenting and PDF export.
- **Agents:** Claude Code, Codex and Antigravity, plus a mock agent for trying it without tokens.
- Settings live in `~/.hackmango/`, and everything a project makes in its `.hackmango/` folder.
