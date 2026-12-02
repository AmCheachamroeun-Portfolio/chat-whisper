# Privacy and visibility

Settings screen: [[features · settings · preference-settings.tsx|preference-settings]] (Privacy). Threats and protections: [[docs · SECURITY]].

| Choice | Where it is enforced |
| --- | --- |
| Show when I'm online, Show last seen | Realtime Database rules read `prefs/{uid}`; see [[Presence and typing]] |
| Read receipts | Firestore rule on `conversations/{cid}/receipts/{uid}` checks `users/{uid}.preferences.readReceipts`. With it off you neither share nor see receipts. The interface also hides ticks, but the rule is what stops the writes |
| Appear in search | `publicProfiles.discoverable`; the list rule only returns profiles where it is true, and the query in [[features · profile · profiles.ts|profiles.ts]] asks for that. Opening a known profile still works |

## Notes

- Your own read position is in `users/{uid}/readStates`, readable only by you. Older positions in the shared member record are moved by `migrateReadState` the first time a conversation is opened.
- Existing profiles get `discoverable: true` once, when their owner next signs in ([[features · auth · auth-provider.tsx|auth-provider]]).
- Typing signals follow conversation membership, not the online setting.
- Rule tests for all of this are in [[tests · emulator · rules.test.ts]] and have not been run yet.
