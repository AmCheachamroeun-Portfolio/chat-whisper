# Requests, reporting and sharing

Background: [[docs · SECURITY]], [[docs · DATABASE]]. Added 5 December 2026; not tested.

## Contact requests

- Server only: [[server · services · requests.ts|requests service]] through [[app · api · requests · route.ts|/api/requests]]. A request doubles as a message request: its note becomes the first message on acceptance.
- Browser: one bounded listener in [[features · requests · store.ts|requests store]]; [[features · requests · request-dialog.tsx|request-dialog]], [[features · requests · request-lists.tsx|request-lists]].
- "Who can start a chat with you" is enforced for new direct chats and group additions only.

## Reports

- [[server · services · reports.ts|reports service]] through [[app · api · reports · route.ts|/api/reports]]; dialog in [[features · reports · report-dialog.tsx|report-dialog]].
- No browser can read them. Review with `scripts/reports.mjs`. Only the reported message or public profile is copied.

## QR codes

[[features · sharing · qr-share.tsx|qr-share]] draws them locally (`uqr`) for invite links and [[features · sharing · profile-share.tsx|profiles]].

## Legal pages and App Check

- `/privacy` and `/terms` are drafts until `src/lib/legal.ts` is filled in: [[features · marketing · legal-page.tsx|legal-page]].
- App Check is optional and off: [[server · app-check.ts|app-check]], [[lib · firebase · client.ts|client]].

## Add contact versus request

- **Add contact** only writes to your own contacts. The other person is not told. It is not a request.
- A **request** (server only, `/api/requests`) is needed only when the other person allows chats from contacts only and you are not one of theirs. It then shows as waiting for you, and as an incoming request (badge on Contacts, no notification) for them. They can accept or decline, and you can cancel. Only an accepted request creates a notification, for the sender.

Related: [[Privacy and visibility]], [[Data and security rules]]
