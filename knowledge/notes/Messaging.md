# Messaging

One-to-one and group conversations. Background: [[docs · ARCHITECTURE]], [[docs · PERFORMANCE]].

## Sending (browser only, no API route)

1. [[features · chat · composer.tsx|composer]] hands the message to [[features · chat · use-composer-driver.ts|use-composer-driver]], which calls `enqueue` in [[features · chat · outbox.ts|outbox]]. The composer itself knows nothing about Firebase ([[features · chat · composer-driver.ts|composer-driver]]), so the [[Guest demo]] reuses it.
2. The item is saved on the device ([[lib · indexeddb · db.ts|db.ts]]) and shown as sending.
3. `flush` sends one at a time, 350 ms apart, under a browser lock so tabs do not double-send.
4. `commitMessage` in [[features · chat · repository.ts|repository]] writes one batch: message, conversation summary, sender's member record.
5. `firestore.rules` checks the batch as a whole. A failed send stays in the outbox with retry and discard.

## Receiving and read state

- [[features · conversations · workspace.ts|workspace]] listens to the conversation list, your per-conversation settings and your read positions.
- [[features · chat · use-messages.ts|use-messages]] supplies messages for the open chat (live window of 30 growing to 120, then older pages), shown by [[features · chat · message-list.tsx|message-list]] inside [[features · chat · chat-view.tsx|chat-view]], under [[features · chat · thread-header.tsx|thread-header]].
- Pinned and opened conversations outside the loaded list get their own listener in the workspace.
- Unread = conversation `messageCount` minus the member's `readCount` (`markRead` in the repository).

## Changing messages

| Action | Path |
| --- | --- |
| Edit, react | Direct Firestore write (`editMessage`, `setReaction`) |
| Delete | Server: [[server · services · messages.ts|messages service]]. Soft delete, quoted copies in replies are scrubbed, then the file is released |
| Forward | Server: same service, so both memberships are checked |

## Groups

- Create and manage: [[server · services · groups.ts|groups service]]
- Role permissions: [[features · groups · permissions.ts|permissions.ts]]
- Shared server helpers, system messages and notifications: [[server · services · shared.ts|shared.ts]]
- Direct conversations get a fixed ID per pair of people: [[server · services · conversations.ts|conversations service]]

## Tests

[[tests · unit · outbox.test.ts]], [[tests · unit · messages.test.ts]], [[tests · unit · permissions.test.ts]], [[tests · e2e · messaging.spec.ts]]

Related: [[Data and security rules]], [[Media]], [[Presence and typing]], [[Guest demo]]
