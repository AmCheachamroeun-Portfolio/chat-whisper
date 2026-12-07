# Messaging

One-to-one and group conversations. Background: [[docs · ARCHITECTURE]], [[docs · PERFORMANCE]].

## Sending (browser only, no API route)

1. [[features · chat · composer.tsx|composer]] hands the message to [[features · chat · use-composer-driver.ts|use-composer-driver]], which calls `enqueue` in [[features · chat · outbox.ts|outbox]]. The composer itself knows nothing about Firebase ([[features · chat · composer-driver.ts|composer-driver]]), so the [[Guest demo]] reuses it.
2. The item is saved on the device ([[lib · indexeddb · db.ts|db.ts]]) and shown as sending.
3. `flush` sends one at a time, 350 ms apart, under a browser lock so tabs do not double-send.
4. `commitMessage` in [[features · chat · repository.ts|repository]] writes one batch: message, conversation summary, the sender's send time and (when known) their own read position. A read receipt is shared afterwards if read receipts are on.
5. `firestore.rules` checks the batch as a whole, including that the preview and any reply quotation match the real message (`storedPreview` in [[features · chat · model.ts|model]]). A failed send stays in the outbox with retry and discard.

## Receiving and read state

- [[features · conversations · workspace.ts|workspace]] listens to the conversation list, your per-conversation settings and your read positions.
- [[features · chat · use-messages.ts|use-messages]] supplies messages for the open chat (live window of 30 growing to 120, then older pages), shown by [[features · chat · message-list.tsx|message-list]] inside [[features · chat · chat-view.tsx|chat-view]], under [[features · chat · thread-header.tsx|thread-header]].
- Pinned and opened conversations outside the loaded list get their own listener in the workspace.
- Unread = conversation `messageCount` minus your private `readCount` in `users/{uid}/readStates` (`markRead` in the repository). Others only see a separate receipt time, written only while read receipts are on. Older positions in the member record are moved by `migrateReadState`. See [[Privacy and visibility]].
- Pins, Saved Messages and shared media: [[Saved messages and pins]].

## Changing messages

| Action | Path |
| --- | --- |
| Edit, react | Direct Firestore write (`editMessage`, `setReaction`) |
| Delete | Server: [[server · services · messages.ts|messages service]]. Soft delete, quoted copies in replies are scrubbed, then the file is released |
| Forward | Server: same service, so both memberships are checked |
| Pin, unpin | Server: `setPinned` in the same service; messages stay in place and only IDs are stored |
| Delete for me | Direct write: the ID joins `hidden` in your conversation settings (at most 500) |

Older pages read once still receive edits and deletions through two bounded listeners. Jumping far back opens [[features · chat · context-dialog.tsx|context-dialog]].

Selecting several: [[features · chat · use-selection.ts|use-selection]], [[features · chat · selection-bar.tsx|selection-bar]]. Finding an older message: [[features · chat · use-seek.ts|use-seek]] and [[features · chat · jump-request.ts|jump-request]].

## Per-conversation choices

[[features · conversations · conversation-preferences.tsx|conversation-preferences]]: timed mute, clear history for me, wallpaper, hide notification text. Export: [[features · conversations · export-format.ts|export-format]].

## Groups

- Create and manage: [[server · services · groups.ts|groups service]]
- Role and group permissions (who may send, edit, add, pin): [[features · groups · permissions.ts|permissions.ts]], enforced again in the rules and server
- Invite links: [[server · services · invites.ts|invites]]. Only a hash of the secret is stored; removal records stop removed people rejoining
- Shared server helpers, system messages and notifications: [[server · services · shared.ts|shared.ts]]
- Direct conversations get a fixed ID per pair of people: [[server · services · conversations.ts|conversations service]]

## When sending seems to hang

- The open chat decides where to put the "new messages" line from the person's read position. It waits for that only until the position is known, the lookup failed, or the server has answered: [[features · chat · model.ts|readPositionSettled]] in [[features · chat · chat-view.tsx|chat-view]]. Before 7 December 2026 a refused lookup left the spinner on for ever.
- Read positions are listened to in [[features · conversations · workspace.ts|listenToReadStates]]. A refusal sets `readsFailed` and logs a `[ChatWhisper]` line naming the error code.
- Every live read of a person's own data reports refusals the same way: [[lib · firebase · listener-errors.ts|listener-errors]] logs one line, records the failure, and [[features · shell · setup-status.tsx|setup-status]] shows a notice at the top. Contact requests and notifications show "aren't loading" instead of an empty list. Refusals while signing out are ignored.
- A message the server refuses after the retries is marked failed and logged with its code: [[features · chat · outbox.ts|outbox]]. `permission-denied` there usually means the hosted rules are older than the app: [[Hosted Firebase checklist]].

## Tests

[[tests · unit · outbox.test.ts]], [[tests · unit · messages.test.ts]], [[tests · unit · permissions.test.ts]], [[tests · unit · pins-and-saved.test.ts]], [[tests · e2e · messaging.spec.ts]], [[tests · unit · read-position.test.ts]], [[tests · unit · send-rejection.test.ts]], [[tests · unit · listener-errors.test.ts]], [[tests · unit · live-lists-refused.test.ts]], [[tests · emulator · server-shape.test.ts]]

Related: [[Data and security rules]], [[Media]], [[Presence and typing]], [[Guest demo]]
