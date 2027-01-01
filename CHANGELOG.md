# Changelog

## Unreleased

- **Finding an idea uses far fewer tokens.** Web research runs on a budget, and fixing a badly formatted answer no longer repeats the research behind it.
- **Finish early.** "Finish with what I have" stops the research and builds results from what was found so far. It also works on a cancelled run, or one your usage limit stopped. Ideas nobody checked for novelty say so.
- **Build explains itself.** The Build page now says in plain words what is being added and what already works; every command is still in the Live log.
- **Review each milestone.** The build stops when a milestone is finished: start the app from the page, try it, have things changed, then continue. Untick the box to build straight through.
- **Ask anything while it builds.** Messages on the Build page are answered straight away without stopping the build.
- **Change or fix the app by message,** during the build and after it is finished. Each change is made on its own and listed with its result.
- **Pick the model for a build.** Choose it before you start, or pause and change it for the tasks that are left.
- **Edit the deck by chat.** "Ask the coach" is now "Chat": ask for a change and it is made in the deck straight away, with an Undo. It knows which slide you have open.
- **Fixed: text typed on a slide was lost** when you clicked an empty part of the slide.
- **Details:** the deadline is a date and time picker, and submission requirements can be added, edited and deleted.
- **Fixed: Idea and Plan failed in the installed app** because their prompt files were missing from the package.
- **`hackmango` opens the current folder wherever it is.** Projects outside your home folder (`C:\Projects`, another drive) used to end in the folder picker; now they open straight away, and stay in recent projects.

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
