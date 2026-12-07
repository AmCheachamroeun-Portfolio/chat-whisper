# Performance and cost

Firestore charges per document **read** and **write**. The Firebase and Cloudinary figures here are estimates from the code, **not measurements**. Check the Firebase usage dashboard once the app is connected.

## Keeping cost down

- Only the open chat streams messages: 30, growing to at most 120 as new ones arrive; older ones page in 30 at a time.
- The conversation list loads 40 at a time.
- Unread counts come from two numbers, with no per-message read records.
- Profiles are cached for 10 minutes and requests are shared.
- Typing writes at most once every 3 seconds, to the Realtime Database.
- Read position writes are delayed 700 ms and sent only when the newest message is on screen.
- No polling and no keep-alive requests.
- Shared media and images load only when needed; photos are shrunk to 1,920 px WebP before upload. The shared-media panel reads 24 at a time on request and shows small (about 256 px) previews instead of the full photos.
- Listeners stop when screens close.

## Listeners

| While | Listeners |
| --- | --- |
| Signed in | own profile, own account, conversations, conversation settings, read positions, notifications, contact requests (at most 100) |
| Chat open | + latest messages, up to 4 older pages, members, read receipts (one record per member, none if you don't share yours); presence and typing; after more than 4 older pages, 2 change listeners (at most 50 each) |
| A conversation with pins | + one listener on at most 5 pinned messages |
| Pinned or open conversations outside the loaded list | + one per conversation (pinned limited to 50) |
| Contacts or blocked screens | + that list |

## Estimated Firestore operations

C = conversations loaded, N = people in a group.

| Action | Reads | Writes |
| --- | --- | --- |
| Open the app, empty cache | about 2 + C (list) + C (read positions) + saved settings + up to 30 notifications + one per direct contact shown | 0 |
| Open a chat | up to 30 messages + N members | 1 if there was something unread |
| Busy chat left open | the window is re-read each time it widens (at most 3 times: 60, 90, 120) | 0 |
| Send a text message | a few reads made by the rules | 3 |
| Each recipient with the app open | about 1, or about 3 with the chat open | 1 when they read it |
| Each read-position update | 0 for others (it is private) | 1 for your position, plus 1 receipt write if read receipts are on, which every other viewer of the chat receives (about 1 read each) |
| Edit | rules reads | 1–2 |
| React | rules reads | 1 |
| Delete | about 4–5 (server, including rate limit) + replies quoting it, + 1 if it has a file | 2–3 + one per quoting reply; with a file, 1 more plus file cleanup |
| Any server request | 1 for rate limiting + the action's own | 1 for rate limiting + the action's own |
| Upload a file | about 5 | about 4 |
| Open a private file (new link) | 3 | 1 |
| Show one photo preview in shared media | 3 | 1 (rate limit) |
| Pin or unpin a message | about 4 | 2 |
| Open Saved Messages for the first time | about 3 | about 5 |
| Group change | members involved, + 1 for a repair record when someone leaves or is removed | members involved + system message + notifications; removal or leaving adds the repair record and its deletion |
| Account deletion | grows with conversations and members | grows likewise |

### The main risk: busy groups

Each reader who has a group open records their position, and (while read receipts are on) every other viewer receives the small receipt change. Cost therefore still grows roughly with **N²** per message, though the position itself is no longer sent to others. Turning read receipts off removes that fan-out for that person. For 10 people all watching, one message is on the order of 12 writes and 100+ reads, so the free daily quota covers only a few hundred such messages. A one-to-one conversation costs far less (about 4 writes and 10 reads), a few thousand messages per day.

If this matters: record read positions less often, or show receipts only in smaller groups.

### Photo previews

Opening the Photos tab in a conversation's details fetches up to 24 small previews, one request each. A request costs about 3 reads and 1 write (the rate-limit counter), so a full page is roughly 72 reads and 24 writes, and previews already shown are kept in memory for the session. This was not measured against a real Firebase project.

### Bundle size (production build, uncompressed JavaScript)

| Route | Before (343a8c9) | After |
| --- | --- | --- |
| `/chats/[conversationId]` | 1,595 KB | 1,606 KB |
| `/chats` | 1,408 KB | 1,413 KB |
| `/sign-in` | 1,528 KB | 1,530 KB |
| `/demo` | 472 KB | 472 KB |
| All JavaScript | 1,918 KB | 1,934 KB |
| CSS | 51 KB | 52 KB |

Measured with Next's own route statistics on 2 December 2026. The additions (pins, Saved Messages, shared media pages, privacy settings) cost about 11 KB on the chat route.

Measured the same way on 5 December 2026, before and after the testing pass (production build without service credentials, uncompressed):

| Route | Before (ce459a4) | After |
| --- | --- | --- |
| `/chats/[conversationId]` | 1,713 KB | 1,714 KB |
| `/chats` | 1,580 KB | 1,580 KB |
| `/sign-in` | 1,557 KB | 1,557 KB |
| `/demo` | 474 KB | 474 KB |
| `/` | 468 KB | 468 KB |
| All JavaScript | 2,134 KB | 2,127 KB |
| CSS | 58 KB | 58 KB |

The growth since 2 December comes from the two releases of 5 December. The first load of `/chats` is about 478 KB compressed, and the largest part is Firebase. No size optimisation was done, and no Lighthouse or device measurements were taken.

The testing pass added a little Firestore work: each removal, departure or account deletion writes, reads and deletes one repair record per conversation, and mirror repair now reads all of a person's blocks (500 at a time) instead of the first 200.

### Added on 5 December 2026

Estimates from the code, not measured. All of these are on request or off by default.

| Action | Cost |
| --- | --- |
| Sending a message with push set up | one extra server request: about 3 reads + 1 per other member; if anyone is registered, about 3 per registered recipient and 2 writes |
| Push left switched on | one confirmation request a day per browser |
| Search older messages in a chat | up to 300 reads per press |
| Search across recent chats | up to 1,000 reads (newest 100 of 10 chats) |
| Export a chat | one read per message, at most 2,000 |
| Shared items tab | 24 reads per page (links: 100 messages) |
| Appearance syncing (opt-in) | one listener; one write after changes settle |
| Invite links | a few reads and writes per create, preview or join |

Listening is otherwise unchanged. Videos (up to 25 MB) use Cloudinary storage and download credits much faster than photos. The messaging SDK is loaded only when push is used.

### Added in the 5 December 2026 completion release

Estimates from the code.

| Action | Cost |
| --- | --- |
| Sending a reply or any message | the rules read the quoted message for a reply: 1 more read |
| Contact request send or accept | about 10 reads, up to about 10 writes |
| Jump to a very old message | up to 17 reads |
| Report | about 5 reads, 2 writes (including rate limit) |
| One-time read-position clean-up per account and browser | up to 500 reads, plus 2 reads and 2 writes per record moved |
| Turning read receipts off | up to 500 conversations read, plus 1 read each to look for a receipt, 1 delete each found |
| App Check, if configured | reCAPTCHA Enterprise assessments, billed beyond its free monthly quota |

## Reconnecting and caching

Firestore's cache shows earlier data immediately. After a short disconnect listeners resume and bill mainly for changes; after roughly 30 minutes offline, Firestore re-runs queries and bills their results again. Evicted or cleared cache means full reads.

## Realtime Database

Costs by data stored and downloaded, and the free plan allows **100 simultaneous connections** (each open tab or device connects). Data is tiny: connection flags, timestamps and mirrors. The mirror grows with N² per group.

## Cloudinary

Storage and downloads use credits; private downloads go through Cloudinary's API and may not benefit from CDN caching, so repeated views cost again. Upload confirmation uses the Admin API (500 per hour on the free plan, so at most about 500 uploads per hour).

## Billing risks

- A public sign-up page can be abused; limits are per account, not per visitor.
- Firestore has no spending cap on Blaze.
- Anyone who can sign in can generate reads.
- Open tabs left running keep receiving updates.

## Front-end

Static pages where possible, fonts served by the app with only needed files, lazy images, and short CSS transitions that respect "reduce motion". The animation library was removed.

Measured on 30 November 2026 with Chrome against a local production build without service credentials (compressed bytes for the first load):

| Page | Before | After |
| --- | --- | --- |
| Landing `/` | 609 KB | 585 KB |
| `/sign-in` | 590 KB | 556 KB |
| `/chats` (setup screen) | 547 KB | 519 KB |
| `/demo` | — | 599 KB |

All JavaScript files together went from 2.04 MB to 1.97 MB uncompressed. Style sheets grew from 40 KB to 53 KB uncompressed. These are download sizes only: no Lighthouse, frame-rate or low-end phone measurements were taken. Blur is the likeliest cost on weak hardware, which is why it turns off there.

## Free-tier fit

Suitable for a demo and small groups of testers. Not sized or load-tested for public traffic.
