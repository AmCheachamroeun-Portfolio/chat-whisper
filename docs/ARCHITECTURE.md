# Architecture

## The idea

One Next.js application. Reading and everyday writing go directly from the browser to Firebase, which keeps messaging fast and cheap. Actions that need authority run on the server.

| Done by the browser (checked by security rules) | Done by the server (checked in code) |
| --- | --- |
| Read conversations, messages, members | Create profile, change username |
| Send, edit and react to messages | Start a direct conversation, create and manage groups |
| Update own read position | Delete a message, forward |
| Pin, mute, archive; contacts; preferences | Block and unblock |
| Presence and typing | Sign uploads, confirm uploads, issue file links |
| | Delete account, repair presence access |

There is no separate backend and no custom socket server.

## Layers

- `app/` — routes. `(marketing)` landing page, `(auth)` account screens, `(app)` signed-in screens, `api/` handlers.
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
- Only the open chat listens to messages (latest 30) and members. Older pages load on demand.
- Local pending, cached and server copies merge by message ID.

## Read state

Each conversation counts its messages; each member stores how many they have read. Unread is the difference. This avoids a write per message per reader. Reading is recorded 700 ms after the newest message is visible.

## Presence and typing

Held in the Realtime Database, which can run an action when a connection drops. Each tab adds its own connection entry, so you stay online while any tab remains. Its rules cannot read Firestore, so the server mirrors just membership, who may see whose presence, and blocks. If a read is refused, the browser asks the server (at most once per page load) to rebuild its entries.

## Offline storage

- Firestore's own cache (40 MB, shared across tabs) holds synced data.
- Dexie holds only drafts (30 days, at most 50) and unsent messages (7 days), in a database per account.
- Without IndexedDB, both fall back to memory for the session.
- Signing out deletes them. Before reading anything, a different account clears what the previous one left.

## State

Zustand stores hold the session, workspace lists, outbox, drafts, profile cache, notifications and toasts. Component state holds everything local.

## Media

`sign` (permission check, media record) → browser uploads straight to Cloudinary → `complete` (server asks Cloudinary what actually arrived, enforces size) → message references the record → rules require the record to belong to the sender and conversation. Viewing goes through `GET /api/media/{id}`.

## Design

Tokens (colours, radius, shadow) are CSS variables in `app/globals.css`, with light and dark values. Typeface: Instrument Sans, served by the app. Accent: a warm ember. Icons: Lucide; emoji appear only as message content.
