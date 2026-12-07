# Hosted Firebase checklist

The repository holds the rules and indexes, but only you can publish them. If the hosted project is behind the code, the app can look broken with no error on screen.

| Check | Where | Expected |
| --- | --- | --- |
| Firestore rules current | Firestore, Rules | Has `match /readStates/{cid}`; published after your last `firestore.rules` change |
| Realtime Database rules current | Realtime Database, Rules | Has `showTyping` under `prefs` |
| Composite indexes (Collection scope, Enabled) | Firestore, Indexes | `conversations`: `memberIds` + `lastActivityAt`; `messages`: `type` + `createdAt`; `publicProfiles`: `discoverable` + `username` |
| Collection group override | Firestore, Indexes, Single field | `members.uid`, scope Collection group |
| Older accounts searchable | `npm run migrate:profiles` (preview), then with `-- --apply` | Preview shows 0 missing. Without it, each older account appears in search only after its owner signs in |
| Optional clean-up | Firestore, TTL | Policies on `rateLimits` and `pushSent`, field `expiresAt` |

Deploy: `npx firebase deploy --only firestore:rules,firestore:indexes,database`, together with the app.

Which rules are online can be told from the symptoms (tested in the emulator): refused read positions and a refused first message mean rules from 2 December or earlier; a working first message but refused contact requests and refused typing preference mean rules from between 2 and 5 December. The app shows a notice at the top when it happens.

Reading the symptoms: `permission-denied` in the console means the rules online are older than the app; `failed-precondition` with a link means an index is missing or building.

Details: [[docs · DEPLOYMENT]], [[docs · SETUP]]. Related: [[Data and security rules]], [[Messaging]], [[Search and storage]].
