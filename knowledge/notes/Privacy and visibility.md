# Privacy and visibility

Settings screen: [[features · settings · preference-settings.tsx|preference-settings]] (Privacy). Threats and protections: [[docs · SECURITY]].

| Choice | Where it is enforced |
| --- | --- |
| Show when I'm online, Show last seen | Realtime Database rules read `prefs/{uid}`; see [[Presence and typing]] |
| Read receipts | Firestore rule on `conversations/{cid}/receipts/{uid}` checks `users/{uid}.preferences.readReceipts`. With it off you neither share nor see receipts, and ones already written are removed ([[features · auth · receipts.ts|receipts]]). The interface also hides ticks, but the rule is what stops the writes |
| Bio: everyone or contacts | A contacts-only bio lives in `profileDetails/{uid}`; the rule opens it to people the owner added who are not blocked ([[features · profile · bio.ts\|bio]]) |
| Show when I'm typing | Realtime Database rule refuses the typing write |
| Who can start a chat, contact requests | Server; see [[Requests reporting and sharing]] |
| Appear in search | `publicProfiles.discoverable`; the list rule only returns profiles where it is true, and the query in [[features · profile · profiles.ts|profiles.ts]] asks for that. Opening a known profile still works |

## Notes

- "Sign out everywhere" revokes all tokens; other devices can keep access for up to an hour. There is no per-device list.

- Your own read position is in `users/{uid}/readStates`, readable only by you. Older positions in the shared member record are moved by `migrateReadState` the first time a conversation is opened.
- Profiles older than the setting have no `discoverable` and are left out of search. `settleProfileDefaults` in [[server · services · profiles.ts|profiles]] fills it in on the owner's next sign-in (`POST /api/profile/defaults`, called by [[features · auth · auth-provider.tsx|auth-provider]]), and the owner's script `npm run migrate:profiles` does it for everyone else. It fills only a missing value, in a transaction, and never changes `false`. The value is `true` as before, except `false` for people who limit chats to contacts or turned requests off (`legacyDiscoverable`).
- Typing has its own switch, independent of the online setting.
- Rule tests for all of this are in [[tests · emulator · rules.test.ts]] and [[tests · emulator · server-shape.test.ts]] (run with `npm run test:rules`; they pass).
