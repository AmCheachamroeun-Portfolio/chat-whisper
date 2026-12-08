# Test plan

# Contact workflow pass, 7 December 2026 (evening)

Add to contacts and Send contact request are now separate, and a request notifies the person asked. Run in the same virtual machine as the pass below; **no browser could be started here**, so none of the screens were looked at and no browser test ran.

| Command | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Pass |
| `npm test` | 359 passed (39 files) |
| `npm run test:rules` | 109 passed (3 files), including a notification for a request, nobody forging its outcome or a `connected` contact, and a conversation surviving a request being sent and cancelled |
| `npm run test:e2e:emulator`, `npm run test:e2e` | **Not run** (a browser could not be started) |

## Manual checks for the contact workflow

Use three accounts: Jiwoo (A), Ian (B) and Cara (C). Keep A and B signed in in two browsers and watch both.

- [ ] **Saving is private.** A opens B's profile and presses **Add to contacts**. B gets no notification, no badge, no toast. A's profile screen for B says "In your contacts"; the line under the button says B isn't told.
- [ ] **A request is explicit.** On the same profile A presses **Send contact request** (still offered after saving). B's bell and Contacts badges each go up by one without reloading, and, if B is in the app, a toast says Jiwoo sent a request. A's profile now says "Request pending" with a **Cancel contact request** button.
- [ ] **B answers from three places.** In Notifications, in Contacts, and on A's profile, B sees Accept and Decline. After accepting in one place, the other two update at once, both badges drop, both people show "Connected", and A gets a "accepted your request" notification.
- [ ] **No duplicates.** Press **Send contact request** twice quickly, repeat from a second tab, then reload: B has one request and one notification.
- [ ] **Cancelling.** A sends a request, then cancels it: B's request disappears from Contacts, its notification stays but says "Jiwoo cancelled this request" and no longer counts as unread. A sends again: B gets a fresh unread notification.
- [ ] **Declining.** B declines: B's notification says "You declined this request"; A sees the request simply end, with no message, and cannot ask again for 30 days.
- [ ] **Privacy settings still apply.** With B set to "contacts only", A pressing Message opens the request dialog saying so. With B not accepting requests, sending is refused. A blocked person cannot send a request and a block removes a waiting one.
- [ ] **Nothing existing is lost.** Existing chats, messages and contacts of A and B are unchanged after sending, cancelling, declining and accepting.
- [ ] **Offline.** With the network off, **Send contact request** fails with a message and does not show "Request pending"; after reconnecting it works.
- [ ] **Look.** Profile, Contacts and Notifications keep the glass look at phone width and desktop width, in light and dark, and text fits at the largest text size.

# Testing pass, 7 December 2026

Run in a Linux virtual machine on a copy of the project, with Node 22 (the project pins 24.x) and the Firebase emulators from your Mac's cache on Java 25. No real Firebase or Cloudinary service was contacted, so **the hosted project itself was not inspected**.

| Command | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Pass |
| `npm test` | 319 passed (38 files): 286 from before plus 33 new |
| `npm run build` | Pass (55 pages) |
| `npm run test:rules` (Firestore and Realtime Database emulators) | **102 passed (3 files)**: 70 rule and 19 service tests from before, 7 for the first message in a new chat, and 6 new ones that run the server's own code and then act as the signed-in browser (`server-shape.test.ts`) |
| Same rules tests against the 2 December rules (`343a8c9`) | The two tests for "send the first message" and "see a waiting request" **fail**, as they should: this reproduces the reported symptoms |
| `npm run test:e2e:emulator`, `npm run test:e2e` | **Not run**: the browser download is blocked here |

New unit tests: people search, read position failure, a refused send, the Firebase configuration files agreeing with the server, a refused live list being reported (`listener-errors.test.ts`, `live-lists-refused.test.ts`), profiles older than the search setting (`profile-visibility.test.ts`; emulator: `server-shape.test.ts`, search across old and new profiles).

## Manual checks for the three reported problems

Do these with two accounts (A and B) after deploying the rules and indexes ([DEPLOYMENT.md](DEPLOYMENT.md)).

- [ ] **Search.** A searches B's username: B appears. Block the network (browser developer tools, Offline) and search again: the message says search isn't working, and does **not** say "No matches".
- [ ] **Add contact is not a request.** A presses Add contact on B: B is in A's contacts at once, B gets nothing. A can start a chat if B allows chats from everyone.
- [ ] **Requests.** Set B's "who can start a chat" to contacts only. A (not in B's contacts) tries to start a chat: a request is sent and A sees it as waiting. B sees it in Contacts, with a badge on the Contacts button (sending a request creates no notification), and can accept or decline; A can cancel while it waits. After B accepts, A gets a notification and both can chat.
- [ ] **Older accounts in search.** In the Firebase console, an older profile with no `discoverable` field (for example `ana`) does not appear in search. Run `npm run migrate:profiles` (preview) and check the counts, then `-- --apply`: `ana` now has `discoverable: true` and appears; a profile that already had `false` still has it and does not appear; running it again reports 0 missing. Signing in as an older account fills in the field the same way.
- [ ] **First message.** A starts a new chat with B, types "Hi", presses Send: the message appears at once, the chat list shows it, B receives it live.
- [ ] **Failure is visible.** Before deploying the rules: the red notice at the top says some data can't be loaded; contact requests and notifications say they aren't loading instead of showing an empty list; a sent message ends up **Not sent**, never a spinner that does not stop; the console shows `[ChatWhisper]` lines with the error code.
- [ ] **Recovery.** After deploying the rules and reloading: the notice is gone, and **Retry** on the earlier **Not sent** messages sends them.
- [ ] **Offline.** Turn the network off, send a message (it waits), turn it on: it sends by itself.

# Testing pass, 5 December 2026

Run on Linux with Node 24.14.0, npm 11.9.0, Java 21 and Google Chrome, on the fixes described in [SECURITY.md](SECURITY.md#fixed-in-the-5-december-2026-testing-pass). No real Firebase or Cloudinary service was contacted.

| Command | Result |
| --- | --- |
| `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build` | Pass (55 pages built, without service credentials) |
| `npm test` | 286 passed (32 files). Before the pass: 165 of 166, the failure being an out-of-date expectation |
| `PW_CHANNEL=chrome npm run test:e2e` | 56 passed, 18 skipped (need emulators, or do not apply to the phone layout) |
| Auth emulator only: `auth`, `setup`, `public` and `demo` browser tests | 58 passed, 10 skipped |
| `npm run test:rules` | **Blocked**: the Firestore emulator could not be downloaded. 70 tests have never run |
| `npm run test:e2e:emulator` | **Blocked** for the same reason |
| Firefox and WebKit projects, real Safari, real phones | **Not run** |

## Still to run on your computer

1. `npm run test:rules` (downloads the emulators the first time; needs Java 21 or newer).
2. `npm run test:e2e:emulator`
3. `npx playwright install firefox webkit`, then `PW_ALL_BROWSERS=1 npx playwright test public.spec.ts demo.spec.ts --project=firefox --project=webkit --project=webkit-phone`

For each failing test, decide whether the code or the expectation is wrong. Do not weaken a test just to pass.

## Tests added

- Unit: removal and repair of live access, file removal and clean-up (against stand-ins for Firestore and Cloudinary), invite links, contact requests, reports, push delivery rules, App Check, export and sharing, account switching on one device, the offline page.
- Emulator (not yet run): conversation previews and quotations, receipts, preferences, contact requests and reports, server-only collections, typing and access after removal, files of deleted messages, invite links used simultaneously.
- Browser: keyboard use of menus and dialogs, large text on small screens, the offline page and recovery.

A ticked box below would mean someone has done that check. Unit tests now cover part of several of these in isolation; that does not replace the check.

# Completion release

## First: the emulator tests

- [ ] `npm run test:rules` and `npm run test:e2e:emulator` pass
- [ ] Bundle sizes compared on your computer if they matter ([PERFORMANCE.md](PERFORMANCE.md))

## Rules (many now have emulator tests, not yet run)

- [ ] Conversation preview: honest text, long, multi-line and emoji text, file name, photo, video, voice are accepted; any other wording, sender or type is refused
- [ ] Reply quotation: matching quote accepted; altered words, wrong sender or type, quoting a deleted message's words, a message from another conversation refused
- [ ] Receipts: a member who does not share cannot read others'; their own stays readable; switching back on works
- [ ] Preferences: each new key accepts valid values only; an account without the new keys still saves
- [ ] `contactRequests` readable only by the two named; `requestCooldowns` and `reports` closed to everyone
- [ ] Realtime Database: typing write refused when hidden, removal still allowed
- [ ] Media with status `retiring` cannot be attached or completed

## Messages and conversations

- [ ] Older pages beyond the fourth: edits and deletions appear
- [ ] Jump to a very old quoted message, pin and search result; deleted and hidden originals
- [ ] Offline send with a reply whose original was edited or deleted meanwhile; recovery after closing mid-send delivers once and still asks for a notification
- [ ] Links in photo, video and file captions appear under shared links
- [ ] Pin 50, then one more; pinned conversations outside the loaded list stay visible
- [ ] Drafts and a waiting file across two tabs and after reload; file removed after sending; storage full

## Contact requests

- [ ] Send, accept, decline, cancel; both asking each other; repeats; 30-day wait; 50 waiting
- [ ] The note arrives once as the first message, with correct unread counts, also into an existing conversation
- [ ] "My contacts only": new chat and group addition refused with a way to ask; existing chats, groups and invite links unaffected
- [ ] Requests off; blocked either way (same wording); blocking removes pending ones; account deletion removes them
- [ ] Existing contacts and conversations unchanged

## Reports

- [ ] Message and profile reports; repeat says already received; 10 per hour; not your conversation, system message, yourself: refused
- [ ] No browser account can read `reports`; `scripts/reports.mjs` list, show, resolve, prune (preview and `--apply`) on a test project

## Privacy

- [ ] Read receipts off: earlier marks disappear (also when switched off while offline, after reconnecting)
- [ ] Typing hidden on two devices
- [ ] One-time read-position clean-up at sign-in; migration script preview and apply

## Groups and invites

- [ ] Many revoked and expired links: live ones still listed; limit of 10 holds with simultaneous creation
- [ ] Block between joiner and creator, owner or admin, including blocking during the join
- [ ] Invite opened signed out, through sign-up and verification in a new tab; expires after 2 hours; not carried to another account
- [ ] Scan invite and profile QR codes with iOS and Android cameras, light and dark; copy, share, save picture

## Push (needs a real Firebase project)

- [ ] Network drop and server error right after sending: retried once reachable, never twice
- [ ] Close the app right after sending, reopen within 4 minutes
- [ ] Safari, including the installed iOS app: a visible window still gets a quiet notification and the subscription survives many messages
- [ ] Click reuses an open window

## Media and installed app

- [ ] Record voice in Safari, Chrome, Firefox; play each in the others
- [ ] Offline page reloads on reconnect; app shortcuts; service worker update from the previous version
- [ ] Local database upgrade from version 2 with drafts, queue and wallpapers

## App Check (only if you set it up)

- [ ] Tokens attached to API and file requests; no Content Security Policy errors
- [ ] With `APP_CHECK_ENFORCE=true`: requests without a token refused, normal use unaffected, expired token recovers

## Legal pages, appearance, accessibility

- [ ] `/privacy` and `/terms` reachable signed out, from the landing page, sign-in and settings; draft notice disappears once `src/lib/legal.ts` is complete
- [ ] New dialogs with keyboard only, a screen reader, 200% zoom and a small phone with the keyboard open

## Maintenance scripts (test project only)

- [ ] `npm run migrate:profiles`: preview writes nothing; `-- --apply` fills in only missing `discoverable` values; `false` stays `false`; a second run reports 0 missing
- [ ] `cleanup-uploads.mjs --unreferenced`: preview deletes nothing; referenced, forwarded, avatar and group-photo files survive `--delete`; interrupted run recovers

# Feature release

## Messages

- [ ] Video: accepted types and the 25 MB limit; progress, cancel, retry; playback; wrong or renamed files refused by the server
- [ ] Delete for me hides only for that account, survives reload and works up to 500; delete for everyone removes pin, preview and quoted words
- [ ] Select several: copy, forward, delete; limit of 30; selection ends when leaving the chat
- [ ] Forward to several chats, including a group where only admins can post (refused)
- [ ] Jump to first unread, to a quoted message, a pin and a search result, including very old and deleted ones

## Conversations

- [ ] Mute for 1 hour, 8 hours, 1 week, forever; expiry without a reload; unmute
- [ ] Clear history for me: other members unaffected; new messages appear; search, shared items and export respect it
- [ ] Sort and filters; hide message text for one chat
- [ ] Export text and JSON: blocked, deleted, hidden and cleared messages; no links to files, tokens or hidden fields; stops at the chosen size

## Groups

- [ ] Each permission set to "Admins only": enforced by rules for direct writes, not only in the interface; only the owner can change them
- [ ] Invite links: expiry, use limit, revoke, 10 active at most; creator demoted or removed; blocked creator or owner; full group; already a member
- [ ] A removed member loses messages, presence, typing and file access, and cannot rejoin by link; an admin can add them back
- [ ] Opening an invite while signed out, through sign-up and onboarding

## Privacy and account

- [ ] Contacts-only bio: stranger, contact added by the owner, someone who only added the owner, blocked person; direct database reads
- [ ] Sign out everywhere: asks for recent sign-in; other browsers lose access within an hour; push stops
- [ ] Account deletion removes bio, appearance, push records
- [ ] Sign out on a shared computer, then another account: no drafts, queue, wallpapers or notifications carry over

## Search and shared items

- [ ] Each filter alone and combined; accents; the coverage wording matches what was read; stopping mid-search
- [ ] Shared tabs page correctly, handle unavailable files, and jump to the original

## Offline and storage

- [ ] Send offline, reload, reconnect: delivered exactly once; two tabs open
- [ ] Each clearing action keeps what it says it keeps; nothing on the server changes
- [ ] Full storage and private browsing show a readable message
- [ ] Upgrade from the previous local database with drafts and unsent messages in it

## Installable app

- [ ] Install in Chrome, Edge, Android; add to home screen on iOS; Firefox shows guidance only
- [ ] Offline page; update prompt after a new deployment; "Later" and "Update"; two tabs
- [ ] Cache Storage holds no pages, API responses or attachments

## Push (needs a real Firebase project)

- [ ] Permission asked only after pressing the switch; denied and unsupported states
- [ ] Direct and group messages, forwarded messages; app closed, in background, and visible (no duplicate)
- [ ] Muted, timed mute, blocked, removed member, previews off globally and for one chat: correct or nothing
- [ ] Click opens the right chat; sign out, account switch and "sign out everywhere" stop delivery
- [ ] Dead registrations are removed; a repeated announcement sends nothing
- [ ] iOS 16.4+ installed app

## Appearance, accessibility, demo

- [ ] Every wallpaper in light and dark; own picture; per-chat choice; reset
- [ ] Text sizes with compact spacing, 200% zoom, long names and words, small phone with keyboard open
- [ ] Reduced motion and transparency, from both the system and the app
- [ ] Appearance syncing between two devices; off by default
- [ ] Keyboard only and a screen reader through new dialogs, selection and tabs
- [ ] Demo: forward, delete, pin, Saved Messages, details; the network panel shows no Firebase or Cloudinary requests

## Maintenance script

- [ ] `scripts/cleanup-uploads.mjs` (unfinished uploads) against a test project: preview deletes nothing; `--delete` removes only uploads older than the limit
