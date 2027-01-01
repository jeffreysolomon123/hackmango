# Security

## Reporting a vulnerability

Please report security problems privately, not in a public issue: use [GitHub's private vulnerability reporting](https://github.com/jeffreysolomon123/hackmango/security/advisories/new) for this repository. Include what you found, how to reproduce it, and what an attacker could do with it.

You should hear back within a week. Fixes go into the latest release; please give us a reasonable time to ship one before you publish details.

## How HackMango is meant to be safe

- The server binds to `127.0.0.1` only and refuses requests whose `Host` is not local or whose `Origin` is not HackMango's own page, so other websites and other machines cannot drive it.
- The browser page can open project folders only inside your home folder, or ones you opened before. Only the `hackmango` command, run by you in a terminal, can open a folder elsewhere; it proves itself with a token in `~/.hackmango`. HackMango never follows a path out of the project through a link.
- It has no account, no server of its own and no telemetry. Your coding agent talks to its own service as it normally would.
- The coding agent runs with the access level you choose in Settings, and it is told to stay inside the project folder.

A way around any of these is a vulnerability worth reporting.

## Supported versions

Only the latest version on npm gets security fixes.
