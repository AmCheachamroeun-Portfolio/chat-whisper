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
- Existing profiles get `discoverable: true` once, when their owner next signs in ([[features · auth · auth-provider.tsx|auth-provider]]).
- Typing has its own switch, independent of the online setting.
- Rule tests for all of this are in [[tests · emulator · rules.test.ts]] and have not been run yet.
