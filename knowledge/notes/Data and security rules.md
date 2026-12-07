# Data and security rules

Full schema: [[docs · DATABASE]]. Threats and protections: [[docs · SECURITY]]. The rule files are not part of the graph, so open them directly.

| File | Covers |
| --- | --- |
| `firestore.rules` | Firestore access |
| `database.rules.json` | Realtime Database access |
| `firestore.indexes.json` | Query indexes |

## Firestore

| Path | Browser access |
| --- | --- |
| `users/{uid}` | Own document; may change preferences only |
| `users/{uid}/conversationStates`, `contacts`, `settings/appearance` | Own, with field checks |
| `profileDetails/{uid}` | Owner, and contacts of the owner who are not blocked; the server writes |
| `users/{uid}/readStates` | Own only; the count may not pass the conversation's message count |
| `users/{uid}/blockedUsers` | Read only; the server writes |
| `users/{uid}/notifications` | Read, mark read, delete; the server creates |
| `publicProfiles/{uid}` | Signed-in read; searches capped at 20 and only for `discoverable` profiles; the server writes |
| `conversations/{cid}` | Members read; may update only as part of sending or editing (never `pins`) |
| `conversations/{cid}/members` | Members read; own send time only (old read fields may only be removed) |
| `conversations/{cid}/receipts/{uid}` | Own always; others' only while you share yours too; written only by that member while read receipts are on |
| `conversations/{cid}/messages` | Members read, create, edit own, react; previews and reply quotations must match the real message |
| `contactRequests` | Read by the two people named; the server writes |
| `reports`, `requestCooldowns` | None; server only |
| `usernames`, `media`, `rateLimits`, `mirrorRepairs`, `pushDevices`, `pushTokens`, `pushSent`, `conversations/{cid}/invites` and `removed` | None; server only |

## Realtime Database

| Path | Browser access |
| --- | --- |
| `status/{uid}` | Owner writes; visible to people sharing a conversation, subject to blocks and privacy settings |
| `prefs/{uid}` | Owner only; hiding typing also blocks typing writes |
| `typing/{cid}` | Members of the conversation |
| `members`, `access`, `blocks` | None; the server mirrors them ([[server · mirror.ts|mirror.ts]]) |

## Deploy together with the app

The rules and the server must agree on what a member record holds (`uid`, `role`, `joinedAt`, `lastSentAt`) and where read positions live (`users/{uid}/readStates`). [[tests · emulator · server-shape.test.ts]] runs the server's own code and then the browser's steps under the real rules. [[tests · unit · firebase-config.test.ts]] fails if the index file, the rules or the server drift apart. The hosted project is never changed by the repository: see [[Hosted Firebase checklist]].

## Checks

[[tests · emulator · rules.test.ts]] (rules), [[tests · emulator · services.test.ts]] (server services), [[tests · unit · api-security.test.ts]] (route wrapper and access checks), [[tests · unit · mirror.test.ts]], [[tests · unit · message-services.test.ts]], [[tests · unit · pins-and-saved.test.ts]], [[tests · unit · profile-visibility.test.ts]], [[tests · unit · invites.test.ts]], [[tests · unit · contact-requests.test.ts]], [[tests · unit · reporting.test.ts]], [[tests · unit · app-check.test.ts]], [[tests · unit · push-delivery.test.ts]], [[tests · unit · export-and-sharing.test.ts]], [[tests · unit · account-isolation.test.ts]]

Rule changes only take effect after you deploy them: [[docs · DEPLOYMENT]].
