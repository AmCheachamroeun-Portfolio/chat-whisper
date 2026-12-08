# Architecture

## The idea

One Next.js application. Reading and everyday writing go directly from the browser to Firebase, which keeps messaging fast and cheap. Actions that need authority run on the server.

| Done by the browser (checked by security rules) | Done by the server (checked in code) |
| --- | --- |
| Read conversations, messages, members | Create profile, change username |
| Send, edit and react to messages | Start a direct conversation, create and manage groups |
| Update own read position | Delete a message, forward |
| Mute, archive; contacts; preferences | Block and unblock |
| Presence and typing | Sign uploads, confirm uploads, issue file links |
| | Pin and unpin messages, open Saved Messages |
| | Delete account, repair presence access |
| | Contact requests, reports, one-time privacy clean-ups |
| | Invite links, group permissions |
| | Register a device for push, send notifications |
| | Sign out everywhere |

There is no separate backend and no custom socket server.

## Layers

- `app/` — routes. `(marketing)` landing page, `(auth)` account screens, `(app)` signed-in screens, `demo/` guest demo, `api/` handlers.
- `features/<name>/` — one folder per feature with its screens, hooks and data access.
- `server/` — marked `server-only`, so importing it into browser code fails the build. `http.ts` wraps every handler; `services/` holds the business rules.
- `lib/` — configuration, validation schemas shared by both sides, IndexedDB.

## Sessions

`AuthProvider` turns Firebase's sign-in state into one of: loading, signed out, unverified, onboarding, ready. `RequireSession` guards screens. This protects the interface only; real protection is in the rules and route handlers, which verify the ID token on every request.

## Sending a message

1. The browser creates the message ID and stores the message in the **outbox** (a queue in IndexedDB).
2. It appears immediately as "sending".
3. The queue commits one **batch** (all-or-nothing group of writes): the message, the conversation summary, and the sender's member record.
4. Rules check all three together.
5. On success it leaves the queue. On rejection it is marked failed with Retry and Discard. A retry reuses the same ID; if the message already exists it counts as sent, so there are no duplicates.

Messages are sent one at a time, 350 ms apart (the rules reject bursts under 300 ms). A browser lock stops several tabs sending the same queue.

## Receiving

- The list uses live **listeners** (subscriptions that push changes) for conversations, your per-conversation settings, your read positions and notifications.
- Only the open chat listens to messages and members. The message window starts at the latest 30 and grows with new arrivals, up to 120. Older pages load on demand; up to four stay live and further pages are read once, with two bounded listeners carrying later edits and deletions to them. Jumping to a very old message reads it with a few neighbours instead of the whole history between.
- Pinned (up to 50, the most that can be pinned) and directly opened conversations outside the loaded list get their own listener, so they do not disappear.
- Local pending, cached and server copies merge by message ID.

## Read state

Each conversation counts its messages; each person stores how many they have read, in a record only they can read (`users/{uid}/readStates`). Unread is the difference. This avoids a write per message per reader. Reading is recorded 700 ms after the newest message is visible.

Read receipts are separate: when read receipts are on, opening or sending in a conversation also writes a small "last read" time that the other members can see. The security rule checks the person's `readReceipts` setting, so turning it off stops the writes whatever the browser does, and without sharing you also do not see others' ("sent" only). Positions saved in the older, shared place are moved across the first time each conversation is opened.

## Contact requests

Written only by the server. A request is also the way to reach someone who accepts chats from contacts only: its note becomes the first message on acceptance. One listener (requests naming you, at most 100) feeds the badge and every screen.

**Saving a contact and sending a request are different actions.** Saving ("Add to contacts") is a private write to your own list; nobody is told. Sending a request notifies the other person (a `request_received` notification, the Contacts badge, and a toast if they are in the app), who can accept or decline from their notifications, their Contacts page or your profile. Accepting makes both people contacts marked `connected`. Declining or cancelling closes the request; the person who received it keeps a note of how it ended. A refusal is not shown to the sender. `src/features/requests/relation.ts` holds the rules that decide which status and actions a profile or list row shows.

## Reports

The server copies only the reported message or public profile into a collection no browser can read. Review is a command-line script (`scripts/reports.mjs`); there is no admin screen.

## Saved Messages and pins

Saved Messages is a normal conversation with one member (type `saved`), so sending, files, voice, offline and forwarding all reuse the messaging code. Pins are a short list of message IDs on the conversation, changed only by the server so it can check permissions (anyone in a direct chat; owners and admins in groups). The open chat reads just those pinned messages, at most five, in one listener.

## Presence and typing

Held in the Realtime Database, which can run an action when a connection drops. Each tab adds its own connection entry, so you stay online while any tab remains. Its rules cannot read Firestore, so the server mirrors just membership, who may see whose presence, and blocks. If a read is refused, the browser asks the server (at most once per page load) to rebuild its entries.

## Membership mirror

Firestore is the authority on who belongs to a conversation. After a change, the server writes the Realtime Database mirror from what Firestore says **at that moment**, then checks nothing changed meanwhile, so a slow older request cannot restore access a newer one removed. It retries three times. If it still fails, the conversation is noted in `mirrorRepairs` and a later membership-related request finishes the job.

## Offline storage

- Firestore's own cache (40 MB, shared across tabs) holds synced data.
- Dexie holds drafts (30 days, at most 50), unsent messages (30 days), a picked but unsent file per conversation (7 days, 5 files, 60 MB) and any wallpaper pictures you chose, in a database per account.
- Tabs of the same account tell each other when drafts or the unsent queue change (`BroadcastChannel`).
- Without IndexedDB, both fall back to memory for the session.
- Signing out deletes them. Before reading anything, a different account clears what the previous one left.
- **Settings → Media & storage** shows estimated usage and clears cached messages, app files, or drafts and unsent messages separately. Clearing cached messages first waits for pending writes to reach the server. Firestore cannot evict one conversation from its cache, so cached messages are cleared all together.

## Search

Search runs in the browser. It covers messages already loaded or cached, and on request reads older history in bounded steps (three pages of 100 per press in one conversation; across conversations, the newest 100 messages of the 10 most recent). Filters: words, sender, date range, and media, documents, voice or links. The screen states how far it has looked. No search service is used and no collection is read whole.

## Installable app

`public/sw.js` keeps only the app's own build files and artwork, plus a static offline page. Pages, API responses, messages and attachments are never put in its cache. `/sw-version` names the build so a new deployment is noticed; the new worker waits until the person chooses **Update**. It is registered in production only (and in development only if push is switched on, with caching disabled).

## Push notifications

Optional. Each browser that switches it on registers its Firebase Installation ID with the server. After a message is stored, the sender's browser asks `POST /api/push/notify` (retried for about 4½ minutes if that fails, from a small queue in `localStorage`); the server reads the stored message back, checks the sender wrote it within the last five minutes, applies each recipient's membership, block, mute and privacy choices, announces each message once, and sends data-only messages that the service worker displays. If the sender's app closes before a request gets through, no push is sent: there is no server-side trigger, which would need Cloud Functions on a paid plan. Forwarded messages are announced by the server itself.

## State

Zustand stores hold the session, workspace lists, outbox, drafts, profile cache, notifications and toasts. Component state holds everything local.

## Media

`sign` (permission check, media record) → browser uploads straight to Cloudinary → `complete` (server asks Cloudinary what actually arrived, enforces size) → message references the record → rules require the record to belong to the sender and conversation. Viewing goes through `GET /api/media/{id}`.

## One interface, two data sources

The message list, composer, thread header and media viewer are **view components**: they receive data and callbacks and know nothing about Firebase. Two small interfaces connect them to data:

| Interface | App | Demo |
| --- | --- | --- |
| `ComposerDriver` (drafts, typing, upload, send, edit) | `use-composer-driver.ts` | `demo/use-demo-actions.ts` |
| `MediaSource` (links to attachments) | signed links from the server | local files and object URLs |

`tests/unit/demo.test.ts` follows the demo's imports and fails if they ever reach Firebase, Cloudinary, the server code, IndexedDB or sign-in.

## Design

Tokens (colours, radius, shadow) are CSS variables in `app/globals.css`, with light and dark values. Typeface: Instrument Sans, served by the app. Accent: a calm blue. Icons: Lucide; emoji appear only as message content.

**Materials.** Frosted glass is used for floating chrome (navigation rail, tab bar, headers, composer, menus, panels), never behind message text in bulk. It becomes solid when the browser cannot blur, when reduced transparency or higher contrast is requested, when chosen in Appearance, and on devices reporting 2 GB of memory or 2 processor cores or fewer.

**Wallpapers** are twelve small SVG files in `public/wallpapers/` (about 1–2.5 KB each, a light and dark version of Tide, Silk, Contour, Ridge, Halo and Strata), plus "Plain". A conversation can have its own: a bundled one (saved with your settings for that chat) or your own picture (compressed, kept only on the device).

**Appearance** (wallpaper, text size, spacing, motion, transparency) is stored in `localStorage` under `cw:appearance` and applied before the first paint (`lib/theme.ts`). Optionally, per device, it is copied between your devices through one private document, written at most once per 1.5 seconds of changes.

**Shortcuts** (`features/shortcuts/`) press the same visible controls a pointer would, so they cannot do anything the screen does not offer.
