# ChatWhisper knowledge base

A map of the project. It has two kinds of notes:

| Folder | Who writes it | Safe to edit? |
| --- | --- | --- |
| `Home.md`, `notes/` | You (and AI assistants you ask) | Yes. Graphify never touches them. |
| `generated/` | `node scripts/knowledge.mjs update` | No. Changes are overwritten. Not in Git. |

If the links below look empty, generate the notes first: `node scripts/knowledge.mjs generate`.

## Start here

- [[Architecture and API map]]: layers, and which screen calls which server route
- [[Messaging]]: send, receive, edit, delete, forward, read state, offline queue
- [[Authentication and users]]: sign-in states, onboarding, profiles, contacts, blocking
- [[Data and security rules]]: where data lives and who may touch it
- [[Presence and typing]]: Realtime Database and the server mirror
- [[Media]]: photos, files and voice messages through Cloudinary
- [[Saved messages and pins]]: private notes conversation, pinned messages, shared media
- [[Privacy and visibility]]: read receipts, online status, search visibility
- [[Requests reporting and sharing]]: contact requests, reports, QR codes, legal pages, App Check
- [[Search and storage]]: message search, offline queue, on-device data
- [[Installable app and push]]: service worker, updates, notifications
- [[Hosted Firebase checklist]]: what must be published in the Firebase console, and how to tell it is out of date
- [[Guest demo]]: try the interface without an account

## Project documentation

The full documentation stays in the repository, outside this vault. These links open GitHub (the last pushed version); locally the files are in `docs/`.

- [Setup](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/SETUP.md)
- [Architecture](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/ARCHITECTURE.md)
- [Database](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/DATABASE.md)
- [Security](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/SECURITY.md)
- [Performance](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/PERFORMANCE.md)
- [Deployment](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/DEPLOYMENT.md)
- [Test plan](https://github.com/AmCheachamroeun-Portfolio/chat-whisper/blob/main/docs/TEST_PLAN.md)

## Tests

| Kind | Location | Command |
| --- | --- | --- |
| Unit (Vitest) | `tests/unit/` | `npm test` |
| Security rules and services (emulators) | `tests/emulator/` | `npm run test:rules` |
| End to end (Playwright) | `tests/e2e/` | `npm run test:e2e` |

## Using the graph

- Open **Graph view** for the whole project. Group overview notes (`_COMMUNITY_…`) are filtered out so only real dependencies show.
- Open any note, then **Open local graph** to see its neighbours.
- In a generated note, **Connections** lists what that file uses. **Backlinks** lists what uses it.
- Links come from reading the code. They do not show calls made over the network, such as a screen calling an API route. [[Architecture and API map]] fills that gap.

## Commands

Run these from the project folder.

| Task | Command |
| --- | --- |
| First build, or a full rebuild | `node scripts/knowledge.mjs generate` |
| Refresh after code changes | `node scripts/knowledge.mjs update` |
| Rewrite the notes from the existing graph | `node scripts/knowledge.mjs sync` |
| See what changed since the last build | `node scripts/knowledge.mjs status` |

Everything runs on this computer. No AI service or API key is used.

## First-time setup

1. Install or upgrade Graphify: `uv tool install graphifyy`, or `uv tool upgrade graphifyy` (needs 0.9.123 or newer).
2. On a new computer, for the `/graphify` command in Claude Code: `graphify install --project --platform claude`, then `git checkout CLAUDE.md`. The installer appends a section to `CLAUDE.md` that repeats `AGENTS.md` and tells agents to query the graph even for small tasks.
3. Run `node scripts/knowledge.mjs generate`.
4. In Obsidian choose **Open folder as vault** and select this `knowledge/` folder.

## Privacy

`.graphifyignore` lists what is never indexed, including every `.env` file and the debug logs. `/graphify` and `graphify extract` without `--code-only` can send document text to an AI model. The commands above never do.
