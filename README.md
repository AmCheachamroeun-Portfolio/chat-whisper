# ChatWhisper

**Conversations, beautifully connected.**

ChatWhisper is a real-time messaging web app for one-to-one and group conversations. It is a portfolio project: a single Next.js application that uses Firebase for sign-in and data, and Cloudinary for files.

It is **not end-to-end encrypted**. Data is encrypted in transit and stored with cloud providers; whoever operates the service can technically access it.

## Status

Last checked 30 November 2026. The live site is <https://chat-whisper-green.vercel.app/>.

| What | State |
| --- | --- |
| Firebase and Cloudinary configured, app deployed | Done by the owner |
| Sign-up and sign-in on the live site | Checked by hand by the owner (before the redesign) |
| Lint, type check, production build (no service credentials) | Pass |
| Unit tests | 134 pass |
| Browser tests without any service | 47 pass, 15 skipped |
| Browser tests with the sign-in (Auth) emulator | 49 pass, 13 skipped |
| Database rule tests, server service tests, messaging browser tests | **Not run** (the Firestore and Realtime Database emulators could not be downloaded where this was built) |
| Messaging, groups, files, voice, presence against real services | **Not verified** |
| Safari and Firefox | **Not tested** |

Signed-in screens were also checked visually in Chrome against a private in-memory stand-in for the database. That shows how they look and respond, not that the real services work.

Run `npm run test:rules` and `npm run test:e2e:emulator` before relying on the security rules or the messaging flows. Changes in this repository reach the live site only when you deploy them (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).

## Try it without an account

Open `/demo`. It is the chat interface filled with fictional people. Replies, typing, delivery ticks and uploads are simulated in the browser tab: it signs nobody in, writes nothing to Firebase or Cloudinary, and forgets everything on reload. Only your appearance choices are saved, on your device. It needs no configuration, so it also works in a fresh clone.

The demo covers the conversation list and conversations. Group management, the details panel, contacts and settings exist only in the signed-in app.

## Features

- **Accounts:** email and password or Google, email verification, password reset, unique usernames, profile photo and bio, password change, account deletion.
- **People:** username search, public profiles, contacts, recent people, block and unblock. Email addresses are never shown to others.
- **Messages:** text, photos, files, voice messages, emoji and reactions, reply, edit, delete, forward, copy, date separators, unread marker, sending/sent/read/failed states, retry, typing, online and last seen.
- **Conversations:** direct and group, search, filters, pin, mute, archive, mark unread, drafts, shared photos and files.
- **Groups:** owner, admin and member roles; add, remove, promote, demote, transfer, leave; system messages.
- **Offline:** cached conversations, drafts and an unsent-message queue that sends after reconnecting.
- **Notifications:** in-app alerts, unread badges, and optional browser notifications while the app is open. There is no background push.
- **Appearance:** light and dark themes, four wallpapers or a plain background, larger message text, and solid panels when transparency is reduced.
- **Keyboard:** shortcuts for search, switching conversations, searching inside a chat and showing details. Press `?` for the list.
- **Interface:** phone, tablet and desktop layouts, offline and reconnect notice, upload progress with cancel, photo viewer with previous and next, reduced motion.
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
                notifications, presence, profile, settings, shell, shortcuts,
                demo, marketing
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
| `NEXT_PUBLIC_USE_FIREBASE_EMULATORS` | Local only | Browser |

## Portfolio assets

Screenshots and a short video with fictional people are kept locally in `portfolio-assets/` (not in Git). See `portfolio-assets/PORTFOLIO.md`.

## Documentation

[Setup](docs/SETUP.md) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md) · [Performance and cost](docs/PERFORMANCE.md) · [Deployment](docs/DEPLOYMENT.md)

## Known limitations

**Not verified**
- Everything marked "not run", "not verified" or "not tested" above. Cloudinary behaviour (signed uploads, private download links, raw files) has only been tested against stand-ins.

**Messaging**
- Search covers only messages already loaded or cached on the device. Firestore has no built-in full-text search.
- Live updates are bounded. The newest 30 messages update live and the window grows to 120 as messages arrive; after growth, a message that has slid out updates again once 10 more have slid out. Up to four older pages stay live; pages beyond that are read once (and refreshed after your own changes). After a long disconnect, loaded history resets to the newest page.
- The conversation list preview and a reply's quoted words are limited in length, but the rules cannot check them against the real message. A modified app could write a misleading preview. Deleted messages cannot be quoted again once the updated rules are deployed.
- Pinned conversations outside the loaded list stay visible for the first 20 only.
- Group members can read the group's full history, including from before they joined.
- Blocking someone stops direct messages; it does not hide either person inside groups you share.
- Read receipts cannot be switched off.

**Media**
- Profile and group photos are public to anyone with the link. Message attachments are private.
- Abandoned uploads are not cleaned up (a safe approach is described in [docs/SECURITY.md](docs/SECURITY.md); nothing deletes files today).
- Voice recordings made in some browsers (WebM) may not play in older Safari.
- Shared photos and files show the latest 24.

**Other**
- No background push notifications. Browser notifications work only while the app is open, and some mobile browsers do not support them.
- Theme and appearance are saved per device.
- Cache clearing is all-or-nothing.
- Account deletion keeps messages already sent, shown as from a deleted account.
- If the presence/typing access list cannot be updated after a membership change, the repair is queued and completed by a later server request, not on a timer. Until then someone removed could still see those two signals (never messages).
- The Content Security Policy allows inline scripts (see Security).

## Scope

No AI chat, payments, subscriptions, ads, calls, social feeds or crypto.
