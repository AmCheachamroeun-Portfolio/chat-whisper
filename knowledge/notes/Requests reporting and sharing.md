# Requests, reporting and sharing

Background: [[docs · SECURITY]], [[docs · DATABASE]]. Added 5 December 2026; not tested.

## Contact requests

- Server only: [[server · services · requests.ts|requests service]] through [[app · api · requests · route.ts|/api/requests]]. A request doubles as a message request: its note becomes the first message on acceptance.
- Browser: one bounded listener in [[features · requests · store.ts|requests store]] (with a `failed` flag if it is refused); [[features · requests · request-dialog.tsx|request-dialog]], [[features · requests · request-lists.tsx|request-lists]].
- "Who can start a chat with you" is enforced for new direct chats and group additions only.

## Reports

- [[server · services · reports.ts|reports service]] through [[app · api · reports · route.ts|/api/reports]]; dialog in [[features · reports · report-dialog.tsx|report-dialog]].
- No browser can read them. Review with `scripts/reports.mjs`. Only the reported message or public profile is copied.

## QR codes

[[features · sharing · qr-share.tsx|qr-share]] draws them locally (`uqr`) for invite links and [[features · sharing · profile-share.tsx|profiles]].

## Legal pages and App Check

- `/privacy` and `/terms` are drafts until `src/lib/legal.ts` is filled in: [[features · marketing · legal-page.tsx|legal-page]].
- App Check is optional and off: [[server · app-check.ts|app-check]], [[lib · firebase · client.ts|client]].

## Add to contacts versus Send contact request

Two different actions, labelled as such on a profile and in contact rows ([[features · requests · relation.ts|relation.ts]] holds the words and the rules):

- **Add to contacts** only writes to your own list. Nobody is told. It shows as "In your contacts". It never lets you into someone's chats.
- **Send contact request** (server only, `/api/requests`) notifies the person: a `request_received` notification with one fixed ID per sender, a badge on Contacts and the bell, and a toast if they are in the app ([[features · requests · alerts.ts|alerts]]). They can accept or decline from Notifications, Contacts or your profile. It is also offered after saving, and it is how someone who limits new chats to contacts is reached.
- **States** shown to you: *Sent you a request*, *Request pending* (with Cancel), *In your contacts*, *Connected* (made by an accepted request, `connected: true` on the contact), and, in the recipient's notification, how it ended: accepted, declined or cancelled. The sender is never shown a refusal (deliberate: it avoids pressure and retaliation); they only see the request end and cannot ask again for 30 days.
- **Rules that did not change:** privacy settings (contacts-only chats, not accepting requests), blocking (removes a waiting request and its notification), the 50-waiting limit, the 30-day wait, no duplicates, only the person asked can accept or decline and only the sender can cancel. Existing chats and contacts are never touched. The browser rules are unchanged, and a browser cannot write an outcome or a `connected` contact.
- Tests: [[tests · unit · relation.test.ts]], [[tests · unit · contact-requests.test.ts]], [[tests · unit · requests.test.ts]], [[tests · emulator · server-shape.test.ts]]

Related: [[Privacy and visibility]], [[Data and security rules]]
