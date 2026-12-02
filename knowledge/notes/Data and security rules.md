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
| `users/{uid}/conversationStates`, `contacts` | Own, with field checks |
| `users/{uid}/blockedUsers` | Read only; the server writes |
| `users/{uid}/notifications` | Read, mark read, delete; the server creates |
| `publicProfiles/{uid}` | Signed-in read, lists capped at 20; the server writes |
| `conversations/{cid}` | Members read; may update only as part of sending or editing |
| `conversations/{cid}/members` | Members read; own read position and send time only |
| `conversations/{cid}/messages` | Members read, create, edit own, react |
| `usernames`, `media`, `rateLimits`, `mirrorRepairs` | None; server only |

## Realtime Database

| Path | Browser access |
| --- | --- |
| `status/{uid}` | Owner writes; visible to people sharing a conversation, subject to blocks and privacy settings |
| `prefs/{uid}` | Owner only |
| `typing/{cid}` | Members of the conversation |
| `members`, `access`, `blocks` | None; the server mirrors them ([[server · mirror.ts|mirror.ts]]) |

## Checks

[[tests · emulator · rules.test.ts]] (rules), [[tests · emulator · services.test.ts]] (server services), [[tests · unit · api-security.test.ts]] (route wrapper and access checks), [[tests · unit · mirror.test.ts]], [[tests · unit · message-services.test.ts]]

Rule changes only take effect after you deploy them: [[docs · DEPLOYMENT]].
