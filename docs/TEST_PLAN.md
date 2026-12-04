# Test plan: 5 December 2026 feature release

Nothing below has been run. Lint, the type check and one production build without service credentials pass; unit, rule, service and browser tests were not run against this release, and no new tests were written.

## First: the existing tests

- [ ] `npm test`, `npm run test:rules`, `npm run test:e2e`, `npm run test:e2e:emulator`
- [ ] `npm run build` on Node 24, then compare bundle sizes with [PERFORMANCE.md](PERFORMANCE.md)

For each failure, decide whether the code or the expectation is wrong. Do not weaken a test just to pass.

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

- [ ] `scripts/cleanup-uploads.mjs` against a test project: preview deletes nothing; `--delete` removes only unfinished uploads older than the limit
