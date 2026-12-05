# ChatWhisper

**Conversations, beautifully connected.**

ChatWhisper is a real-time messaging web app for one-to-one and group conversations. It is a portfolio project: a single Next.js application that uses Firebase for sign-in and data, and Cloudinary for files.

It is **not end-to-end encrypted**. Data is encrypted in transit and stored with cloud providers; whoever operates the service can technically access it.

## Status

The live site is <https://chat-whisper-green.vercel.app/>.

**The two 5 December 2026 releases (the feature release and the completion release that followed it) are not verified.** The completion release passes the type check and lint of the changed files, and one production build without service credentials succeeded (on Node 22; the project targets 24). Nothing in it was run against Firebase, Cloudinary or the emulators, no tests were written for it, and the existing tests were not run against it. This work did not deploy anything. The scenarios to cover are in [docs/TEST_PLAN.md](docs/TEST_PLAN.md).

The table below was last checked on 2 December 2026 and describes the version **before** both releases.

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
- **People:** username search, public profiles, contacts, contact requests with an optional first message, profile links and QR codes, recent people, block, unblock and report. Email addresses are never shown to others.
- **Messages:** text, photos, videos, files, voice messages, emoji and reactions, reply, edit, copy, forward to several chats, delete for me or for everyone, select several at once, date separators, unread marker and jump to unread, sending/sent/read/failed states, retry, typing, online and last seen.
- **Pinned messages and Saved Messages:** up to five pins per conversation, and a private conversation with yourself that only you can open.
- **Conversations:** filters and sorting, pin, mute for a while or until you undo it, archive, mark read or unread, clear history for yourself, drafts, export as text or JSON, a wallpaper per chat (including your own picture, kept on the device).
- **Search:** words (accents ignored), sender, date, and photos, files, voice or links; inside a chat or across recent chats; older history on request. The screen says how far it has looked.
- **Shared items:** photos, videos, files, voice messages and links, with previews, a full-screen viewer and a jump to the original message.
- **Groups:** owner, admin and member roles; add, remove, promote, demote, transfer, leave; who may send, edit, add and pin; invite links (with QR codes) that expire, can be limited and can be revoked; system messages.
- **Privacy:** who sees you online and your last seen time, typing indicator, read receipts, username search, bio visibility, who can start a chat with you, whether contact requests are accepted, message text in notifications.
- **Reporting:** report a message or a profile; only the owner can review reports, with a command-line script.
- **Offline and storage:** cached conversations, drafts, an unsent queue that sends after reconnecting (kept in step across tabs), and a picked-but-unsent file kept on the device; storage use and selective clearing.
- **Installable:** add to home screen or desktop, an offline page, and a prompt when a new version is ready.
- **Notifications:** in-app alerts, unread badges, browser notifications while open, and optional push when the app is closed (needs setup).
- **Appearance:** light, dark or system; six wallpapers or none; four text sizes; compact spacing; reduced transparency and motion; optional syncing between your devices.
- **Keyboard:** shortcuts for search, switching conversations, searching inside a chat and showing details. Press `?` for the list.
- **Guest demo:** the chat interface with local fictional data.
- **Legal pages:** `/privacy` and `/terms`, shown as drafts until the operator's details are filled in (`src/lib/legal.ts`).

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

Owner maintenance scripts (run by hand with `node --env-file=.env.local …`; each header explains the options, and the ones that change data only preview unless told to):

| Script | What it does |
| --- | --- |
| `scripts/reports.mjs` | List, read, resolve and prune user reports |
| `scripts/cleanup-uploads.mjs` | Find unfinished or unreferenced uploads |
| `scripts/migrate-read-positions.mjs` | Move old read positions out of member records for accounts that never returned |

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
| `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` | Optional, for App Check | Browser |
| `APP_CHECK_ENFORCE` | Optional; `false` unless you decide to enforce App Check | Server only |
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
- Live updates are bounded. The newest 30 messages update live and the window grows to 120 as messages arrive; after growth, a message that has slid out updates again once 10 more have slid out. Up to four older pages stay live. Pages beyond that are read once; edits and deletions reach them through two listeners limited to the 50 most recent changes, but new reactions on them do not appear until reloaded. After a long disconnect, loaded history resets to the newest page.
- Conversation previews and reply quotations are checked by the database rules against the real message. A very long or multi-line message may be shortened, but a shortened copy must still be the start of the original. Replies created before these rules are deployed stay unchecked, and a stored quotation keeps the old wording after the original is edited.
- At most 50 conversations can be pinned.
- Group members can read the group's full history, including from before they joined.
- Blocking someone stops direct messages and invitations between you; inside groups you both belong to, you still see each other's messages, reactions, typing and read marks. An invite link checks blocking against its creator, the group's owner and admins.
- An invite waiting for sign-in is kept on that browser for two hours.
- "Who can start a chat with you" applies to new chats and new group additions. It does not affect conversations that already exist, or invite links.
- At most 100 pending requests are listed at once, and 50 can be waiting that you sent.
- Turning read receipts off hides them in both directions. Old read positions are moved to a private place as conversations are opened and by a one-time clean-up when you sign in; accounts that never return keep them until the owner runs the migration script.
- "Appear in search" hides you from username search only. People you share a conversation with, or who have your profile link or QR code, can still open your profile.

**Media**
- Profile and group photos are public to anyone with the link. Message attachments are private.
- Nothing cleans up uploads automatically. The owner can run a script that previews unfinished and unreferenced uploads (see [docs/SECURITY.md](docs/SECURITY.md)); it has not been run against a real project.
- Attachments cannot be uploaded offline. A picked file (up to 5, 60 MB in total, for 7 days) is kept on the device so it can be sent later; it is never uploaded without you pressing send. Recorded voice messages are not kept this way.
- Opening the app with no connection after closing it shows the offline page, not cached conversations: caching signed-in pages was ruled out.
- New voice recordings prefer MP4/AAC where the browser can record it. Older WebM recordings may not play in older Safari; the app says so.
- Small photo previews are fetched through the app's own server from Cloudinary. That has not been run against a real Cloudinary account.

**Not built, on purpose**
- Scheduled messages: they need a server-side timer. Calls, stories and the other items under Scope.

**Push notifications**
- Never tried against real Firebase Cloud Messaging, and delivery is not guaranteed. They are requested by the sender's app after sending. A failed request is retried for about 4½ minutes while the app is open; one is lost if the app closes first. iPhone and iPad need the app on the home screen (iOS 16.4 or later).

**Other**
- Appearance syncing is off until switched on per device; wallpaper pictures of your own never leave the device.
- Cached messages can only be cleared all together: the Firestore web library cannot remove one conversation from its cache. Drafts, waiting files and wallpapers can be managed per conversation.
- "Sign out everywhere" can take up to an hour to cut off other devices; there is no per-device sign-out.
- Account deletion keeps messages already sent, shown as from a deleted account.
- If the presence/typing access list cannot be updated after a membership change, the repair is queued and completed after a later server request, not on a timer. Until then someone removed could still see those two signals (never messages).
- App Check is optional and off. File contents are not scanned.
- The Content Security Policy allows inline scripts (see Security).
- Dependency warnings remain (see [Security](docs/SECURITY.md#dependency-warnings)).
- The privacy policy and terms are drafts that need the operator's details and, ideally, legal review.

## Scope

No AI chat, payments, subscriptions, ads, calls, social feeds or crypto.
