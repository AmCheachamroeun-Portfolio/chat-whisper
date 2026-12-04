# ChatWhisper

**Conversations, beautifully connected.**

ChatWhisper is a real-time messaging web app for one-to-one and group conversations. It is a portfolio project: a single Next.js application that uses Firebase for sign-in and data, and Cloudinary for files.

It is **not end-to-end encrypted**. Data is encrypted in transit and stored with cloud providers; whoever operates the service can technically access it.

## Status

The live site is <https://chat-whisper-green.vercel.app/>.

**The 5 December 2026 feature release is not verified.** It passes lint and the type check, and builds without service credentials (on Node 22; the project targets 24). It is not deployed, no tests were written for it, and the existing tests have not been re-run against it. The scenarios to cover are in [docs/TEST_PLAN.md](docs/TEST_PLAN.md).

The table below was last checked on 2 December 2026 and describes the version **before** that release.

| What | State |
| --- | --- |
| Firebase and Cloudinary configured, app deployed | Done by the owner |
| Sign-up and sign-in on the live site | Checked by hand by the owner |
| Lint, type check, production build (no service credentials) | Pass |
| Unit tests | 166 pass |
| Browser tests without any service | 47 pass, 17 skipped |
| Browser tests with the sign-in (Auth) emulator | Passed before the latest changes; **not re-run since** |
| Database rule tests, server service tests, messaging browser tests (including the newest rules for read receipts, pins and search visibility) | **Written, not run**: the Firestore and Realtime Database emulators could not be downloaded where this was built |
| Continuous integration (GitHub Actions) | Added, **has not run yet**; it starts on your next push or pull request |
| Messaging, groups, files, voice, presence against real services | **Not verified** |
| Safari and Firefox | **Not tested** |

Signed-in screens were also checked visually in Chrome against a private in-memory stand-in for the database. That shows how they look and respond, not that the real services work.

Run `npm run test:rules` and `npm run test:e2e:emulator` before relying on the security rules or the messaging flows. Changes in this repository reach the live site only when you deploy them (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## Try it without an account

Open `/demo`. It is the chat interface filled with fictional people. Replies, typing, delivery ticks, uploads, forwarding, pins and deletion are simulated in the browser tab: it signs nobody in, writes nothing to Firebase or Cloudinary, and forgets everything on reload. Only your appearance choices are saved, on your device. It needs no configuration, so it also works in a fresh clone.

The demo covers the conversation list, conversations, Saved Messages, a simplified details view with shared items and per-chat wallpaper, and appearance. Group management, search across chats, contacts and account settings exist only in the signed-in app.

## Features

- **Accounts:** email and password or Google, email verification, password reset, unique usernames, profile photo and bio (shown to everyone or only your contacts), password change, sign out everywhere, account deletion.
- **People:** username search, public profiles, contacts, recent people, block and unblock. Email addresses are never shown to others.
- **Messages:** text, photos, videos, files, voice messages, emoji and reactions, reply, edit, copy, forward to several chats, delete for me or for everyone, select several at once, date separators, unread marker and jump to unread, sending/sent/read/failed states, retry, typing, online and last seen.
- **Pinned messages and Saved Messages:** up to five pins per conversation, and a private conversation with yourself that only you can open.
- **Conversations:** filters and sorting, pin, mute for a while or until you undo it, archive, mark read or unread, clear history for yourself, drafts, export as text or JSON, a wallpaper per chat (including your own picture, kept on the device).
- **Search:** words (accents ignored), sender, date, and photos, files, voice or links; inside a chat or across recent chats; older history on request. The screen says how far it has looked.
- **Shared items:** photos, videos, files, voice messages and links, with previews, a full-screen viewer and a jump to the original message.
- **Groups:** owner, admin and member roles; add, remove, promote, demote, transfer, leave; who may send, edit, add and pin; invite links that expire, can be limited and can be revoked; system messages.
- **Privacy:** who sees you online and your last seen time, read receipts, username search, bio visibility, message text in notifications.
- **Offline and storage:** cached conversations, drafts and an unsent queue that sends after reconnecting, kept in step across tabs; storage use and selective clearing.
- **Installable:** add to home screen or desktop, an offline page, and a prompt when a new version is ready.
- **Notifications:** in-app alerts, unread badges, browser notifications while open, and optional push when the app is closed (needs setup).
- **Appearance:** light, dark or system; six wallpapers or none; four text sizes; compact spacing; reduced transparency and motion; optional syncing between your devices.
- **Keyboard:** shortcuts for search, switching conversations, searching inside a chat and showing details. Press `?` for the list.
- **Guest demo:** the chat interface with local fictional data.

## Technology

Next.js (App Router), React, TypeScript (strict), Tailwind CSS, Firebase Authentication, Cloud Firestore, Realtime Database, Firebase Admin SDK, Cloudinary, Dexie (IndexedDB), Zustand, Lucide, React Hook Form, Zod, Vitest, Playwright, Firebase Emulator Suite.

## How it fits together

```mermaid
flowchart LR
  B[Browser app] -->|sign in| A[Firebase Auth]
  B -->|messages, lists: live reads and rule-checked writes| F[(Cloud Firestore)]
  B -->|presence and typing| R[(Realtime Database)]
  B -->|actions needing authority, with ID token| N[Next.js route handlers]
  N -->|Admin SDK| F
  N -->|membership mirror| R
  N -->|signs uploads, issues short-lived links| C[Cloudinary]
  B -->|direct signed upload| C
  B -.->|drafts and unsent queue| I[(IndexedDB)]
```

In plain words: everyday messaging goes straight from the browser to the database, where **security rules** (checks that run inside the database) decide what is allowed. Anything that changes who may see what (creating conversations, group roles, blocking, files, deletion) goes through the app's own server code.

## Project structure

```
src/
  app/          pages and API route handlers
  components/   shared interface pieces
  features/     auth, chat, contacts, conversations, groups, media,
                notifications, presence, profile, pwa, search, settings,
                shell, shortcuts, demo, marketing
  lib/          constants, validation, client configuration, IndexedDB
  server/       server-only code (Admin SDK, Cloudinary, business rules)
  services/ stores/ hooks/ types/ utils/
firestore.rules  database.rules.json  firestore.indexes.json  firebase.json
tests/unit  tests/emulator  tests/e2e
scripts/    emulator environment, demo data, icon generation
docs/
```

## Run it locally

You need **Node.js 24**. The emulators also need **Java 21 or newer**.

```bash
npm install
```

**Option A: with local emulators (no accounts needed).** Emulators are local stand-ins for Firebase.

```bash
npm run emulators      # terminal 1
npm run seed           # terminal 2: fictional demo data
npm run dev:emulator   # terminal 3: http://localhost:3000
```

Demo sign-in: `sophea@example.com`, password `demo-pass-1` (exists only inside the emulator). Files and voice messages still need Cloudinary.

**Option B: with your own services.** Follow [docs/SETUP.md](docs/SETUP.md), then:

```bash
cp .env.example .env.local   # fill in your values
npm run dev
```

Without any configuration the app still builds and runs; the demo at `/demo` works, and sign-in screens explain which variables are missing.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Develop, build, serve |
| `npm run lint` / `typecheck` | Code checks |
| `npm test` | Unit tests |
| `npm run test:rules` | Database rules and server logic against emulators |
| `npm run test:e2e` | Browser tests without credentials |
| `npm run test:e2e:emulator` | Browser tests against emulators |
| `npm run check` | Lint, types, unit tests, build |
| `npm run emulators` / `seed` / `dev:emulator` | Local development |
| `npm run icons` | Regenerate app icons from the logo |

## Testing

Continuous integration is defined in `.github/workflows/ci.yml` (lint, types, unit tests, build, browser tests, and the emulator tests) and `.github/dependabot.yml` (weekly dependency pull requests; routine updates are grouped, major ones are separate, and nothing merges by itself).

Browser tests need a browser once: `npx playwright install chromium`, or set `PW_CHANNEL=chrome` to use an installed Google Chrome. They build the app and serve it on port 3100.

Some browser tests skip themselves when what they need is not available, and the report shows them as skipped. A skipped test has verified nothing.

## Environment variables

[.env.example](.env.example) lists every variable the app reads. Variables starting with `NEXT_PUBLIC_` are visible to anyone using the site; all others stay on the server.

| Variable | Needed | Seen by |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_URL` | Required in production | Browser |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID`, `_DATABASE_URL` | Required | Browser |
| `FIREBASE_ADMIN_PROJECT_ID`, `_CLIENT_EMAIL`, `_PRIVATE_KEY` | Required | Server only |
| `CLOUDINARY_CLOUD_NAME`, `_API_KEY`, `_API_SECRET` | For files, photos, voice | Server only |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `_VAPID_KEY` | Optional, for push notifications | Browser |
| `NEXT_PUBLIC_USE_FIREBASE_EMULATORS` | Local only | Browser |

## Portfolio assets

Screenshots and a short video with fictional people are kept locally in `portfolio-assets/` (not in Git). See `portfolio-assets/PORTFOLIO.md`.

## Documentation

[Setup](docs/SETUP.md) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [Performance and cost](docs/PERFORMANCE.md) · [Deployment](docs/DEPLOYMENT.md) · [Test plan](docs/TEST_PLAN.md)

## Known limitations

**Not verified**
- Everything marked "not run", "not verified" or "not tested" above. Cloudinary behaviour (signed uploads, private download links, raw files) has only been tested against stand-ins.

**Messaging**
- Search runs on the device. Firestore has no built-in full-text search, and no paid search service is used, so older history is only searched in bounded steps when you ask, and cross-chat search covers the conversations in your list.
- Links in photo or file captions are not listed under shared links.
- Live updates are bounded. The newest 30 messages update live and the window grows to 120 as messages arrive; after growth, a message that has slid out updates again once 10 more have slid out. Up to four older pages stay live; pages beyond that are read once (and refreshed after your own changes). After a long disconnect, loaded history resets to the newest page.
- The conversation list preview and a reply's quoted words are limited in length, but the rules cannot check them against the real message. A modified app could write a misleading preview. Deleted messages cannot be quoted again once the updated rules are deployed. Pinned messages avoid this problem: only the message ID is stored, and the text shown always comes from the real message.
- Pinned conversations outside the loaded list stay visible for the first 20 only.
- Group members can read the group's full history, including from before they joined.
- Blocking someone stops direct messages; it does not hide either person inside groups you share. An invite link checks blocking only against its creator and the group's owner.
- An invite waiting for sign-in is remembered in the same tab only. If email verification opens a new tab, open the invite link again.
- There are no contact requests: adding a contact is one-sided.
- Turning read receipts off hides them in both directions, as in other messengers. Read positions recorded before this change are moved into a private place the first time each conversation is opened, so it can take a while for older conversations to stop exposing them.
- "Appear in search" hides you from username search only. People you already share a conversation with, or who know your username, can still open your public profile.
- Typing indicators are shown to people in the conversation even when "Show when I'm online" is off.

**Media**
- Profile and group photos are public to anyone with the link. Message attachments are private.
- Nothing cleans up uploads automatically. A manual script removes uploads that never finished; finished but unsent files stay (see [docs/SECURITY.md](docs/SECURITY.md)).
- Photos, videos and files cannot be queued while offline. Opening the app with no connection after closing it shows the offline page.
- Voice recordings made in some browsers (WebM) may not play in older Safari. The app now says so instead of failing silently; it does not convert audio.
- Small photo previews are fetched through the app's own server from Cloudinary. That has not been run against a real Cloudinary account.

**Not built, on purpose**
- Scheduled messages: they need a server-side timer. Calls, stories and the other items under Scope.

**Push notifications**
- Never tried against real Firebase Cloud Messaging. They are triggered by the sender's app after sending, so one is missed if that app closes first. iPhone and iPad need the app on the home screen (iOS 16.4 or later).

**Other**
- Appearance syncing is off until switched on per device; wallpaper pictures of your own never leave the device.
- Cached messages cannot be cleared one conversation at a time.
- "Sign out everywhere" can take up to an hour to cut off other devices; there is no per-device sign-out.
- Account deletion keeps messages already sent, shown as from a deleted account.
- If the presence/typing access list cannot be updated after a membership change, the repair is queued and completed by a later server request, not on a timer. Until then someone removed could still see those two signals (never messages).
- The Content Security Policy allows inline scripts (see Security).

## Scope

No AI chat, payments, subscriptions, ads, calls, social feeds or crypto.
