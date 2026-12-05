# Test plan

Nothing below has been run. This file covers the two 5 December 2026 releases: the completion release first, then the feature release before it.

# Completion release

The type check, lint of changed files and one production build without service credentials pass. The privacy, terms, sign-up, landing, privacy-settings, request, report and QR screens were looked at in Chrome with made-up data, which checks layout only. Unit, rule, service and browser tests were not run against this release, and no new tests were written.

## First: the existing tests

- [ ] `npm test`, `npm run test:rules`, `npm run test:e2e`, `npm run test:e2e:emulator`
- [ ] Expect to review these: `tests/unit/api-security` (App Check was added to the request path), `local-store` (new `files` table), `outbox` (quotations are re-read, recovery re-announces), `profile-visibility`; emulator rule tests touching previews, replies, receipts, preferences and typing
- [ ] `npm run build` on Node 24; compare bundle sizes

## Rules (write emulator tests for these first)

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

- [ ] `cleanup-uploads.mjs --unreferenced`: preview deletes nothing; referenced, forwarded, avatar and group-photo files survive `--delete`; interrupted run recovers

# Feature release

For each failing test, decide whether the code or the expectation is wrong. Do not weaken a test just to pass.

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
