# Database

Types: `src/types/models.ts`. Rules: `firestore.rules`, `database.rules.json`. "Server" below means only server code can write.

## Firestore

| Path | Fields | Read | Write |
| --- | --- | --- | --- |
| `users/{uid}` | email, preferences (showOnline, showLastSeen, showTyping, readReceipts, whoCanMessage `everyone` or `contacts`, allowRequests, alerts, appearance), createdAt | Self | Self may change only `preferences`; server creates |
| `users/{uid}/conversationStates/{cid}` | pinned, muted, mutedUntil, archived, markedUnread, clearedAt, hidden (up to 500 message IDs deleted "for me"), wallpaper, hidePreview | Self | Self |
| `users/{uid}/settings/appearance` | theme, wallpaper, textSize, transparency, motion, density, updatedAt | Self | Self (only when device syncing is on) |
| `users/{uid}/readStates/{cid}` | readCount, lastReadAt | Self only | Self, only for conversations they belong to, never beyond the message count |
| `users/{uid}/contacts/{id}` | addedAt; `connected: true` when made by an accepted request | Self | Self may create (`addedAt` only) and delete; only the server sets `connected` |
| `users/{uid}/blockedUsers/{id}` | createdAt | Self | Server |
| `users/{uid}/notifications/{id}` | type, conversationId, conversationName, actorId, read, createdAt | Self | Server creates; self marks read or deletes |
| `publicProfiles/{uid}` | username, displayName, bio, bioVisibility, avatarUrl, avatarMediaId, discoverable, createdAt | Verified users. Opening a known profile is allowed; searches are capped at 20 and return only profiles with `discoverable` true | Server |
| `profileDetails/{uid}` | bio, when limited to contacts (it is then empty on the public profile) | Self; people the owner added as contacts and has not blocked | Server |
| `usernames/{name}` | uid | Server | Server |
| `conversations/{cid}` | type (`direct`, `group` or `saved`), memberIds, participants, createdBy, name, description, avatarUrl, avatarMediaId, locked, permissions (send, edit, add, pin: `all` or `admins`), pins, messageCount, lastMessage, lastActivityAt, createdAt | Members | Server; members update the summary together with a message. `pins` is server-only |
| `conversations/{cid}/members/{uid}` | uid, role, joinedAt, lastSentAt | Conversation members | Server; self updates only the send time. Old `readCount` and `lastReadAt` fields may be removed by their owner but not written |
| `conversations/{cid}/receipts/{uid}` | lastReadAt | That member; other members only while their own `readReceipts` is not false | Only that member, and only while their `readReceipts` preference is not false (the rule checks it) |
| `conversations/{cid}/messages/{mid}` | senderId, type, text, createdAt, editedAt, deletedAt, replyTo, forwarded, attachment, reactions, system | Members | Create, edit and react by rules (a reply's quotation must match the quoted message); delete, forward and system messages by server |
| `conversations/{cid}/invites/{hash}` | createdBy, createdAt, expiresAt, maxUses, uses, revoked. The ID is a hash of the link's secret | Server | Server |
| `conversations/{cid}/removed/{uid}` | removedBy, removedAt: stops a removed person returning by link | Server | Server |
| `contactRequests/{from_to}` | from, to, participants, note (up to 200), createdAt | The two people named | Server |
| `requestCooldowns/{from_to}` | participants, until: a declined sender waits 30 days | Server | Server |
| `reports/{hash}` | reporterId, targetType, targetUserId, targetUsername, reason, details, a copy of the reported message or public profile, status, createdAt, resolution, resolvedAt | Server (owner script) | Server |
| `pushDevices/{uid}` | devices (up to 5): installation ID and time | Server | Server |
| `pushTokens/{hash}` | uid: which account a browser belongs to | Server | Server |
| `pushSent/{cid_mid}` | expiresAt: a message is announced once | Server | Server |
| `media/{id}` | ownerId, purpose, kind, conversationId, publicId, resourceType, deliveryType, name, mime, bytes, format, width, height, url, status (`pending`, `ready`, or `retiring`: being removed, because its message was deleted or the owner's clean-up script is checking it), createdAt | Server | Server |
| `rateLimits/{uid_action}` | windowStart, count, expiresAt | Server | Server |
| `mirrorRepairs/{cid}` | uids, requestedAt | Server | Server (written with every change that removes access, and when a mirror update fails; deleted once the mirror is written) |

Notification types: `group_added`, `group_removed`, `role_changed`, `ownership`, `request_accepted`, `request_received`. A `request_received` notification has the fixed ID `request_{senderUid}` (one per sender, so repeats never stack) and, once the request is no longer waiting, an `outcome` of `accepted`, `declined` or `cancelled` that only the server writes. A block removes it. Message types: `text`, `image`, `video`, `file`, `voice`, `system`. System events now include `member_joined` (joined by invite link).

All additions are optional fields or new collections, so existing data needs no migration; missing preferences take their defaults. `conversations.lastMessage` written by a browser must match the message sent with it.

### Design choices

- **Direct conversation ID** is `d_{smallerUid}_{largerUid}`, so two people cannot have two direct chats. **Saved Messages** is `s_{uid}`, one per person, created the first time it is opened, and its only member is that person.
- **Pins** store only a message ID, who pinned it and when (at most five). The text shown comes from the real message, so a pin cannot say something the message does not.
- **Read positions are private.** Each person's count lives under their own account where nobody else can read it. What others see is a separate receipt (one time per person), which is only written while read receipts are on.
- **Usernames** are unique because each is its own document, claimed in a transaction.
- **No unbounded lists.** `memberIds` is capped at 50; reactions hold at most one entry per member; messages are separate documents.
- **Timestamps** come from the server.
- **Deleting a message** blanks its content and keeps a marker, so order and replies stay stable. Replies quoting it have their copied words replaced with "Message deleted".

### Queries and indexes

If a query needs an index that is not built yet (or not created), Firestore refuses it with `failed-precondition`. The app now shows that as a failure ("search isn't working right now"), not as an empty result, and logs it. Deploy `firestore.indexes.json` with `npx firebase deploy --only firestore:indexes`; an index can take a few minutes to become **Enabled**.

| Query | Index |
| --- | --- |
| My conversations: `memberIds` contains me, newest first, 40 per page | Composite `memberIds` + `lastActivityAt` |
| Shared photos, videos, files or voice (24), and links (text messages, 100): `type` equals, newest first | Composite `type` + `createdAt` |
| Search older messages and export: newest first, 100 per page (export at most 2,000) | Automatic |
| Unexpired invite links (at most 200), and the group's owner and admins | Automatic |
| Pending contact requests naming me, at most 100: `participants` contains me | Automatic |
| My waiting requests (at most 50): `from` equals me | Automatic |
| Older pages that were read once: latest 50 by `editedAt`, and by `deletedAt` | Automatic |
| My member records in every conversation (read-position clean-up): collection group `members` by `uid` | Field override in `firestore.indexes.json` |
| My receipts to remove: my conversations, at most 500 | Composite `memberIds` + `lastActivityAt` |
| Reports I filed (account deletion): `reporterId` equals me | Automatic |
| My read positions: `users/{me}/readStates`, up to 500 | Automatic |
| Receipts in the open chat: `conversations/{cid}/receipts` (one per member, at most 50) | Automatic |
| Pinned messages in the open chat: message IDs `in` the pin list (at most 5) | Automatic |
| Messages newest first, 30 per page | Automatic |
| Username prefix search, up to 20: `discoverable` equals true, ordered by username | Composite `discoverable` + `username` |
| Notifications newest first, 30 | Automatic |
| Media records sharing a file (before deleting it) | Automatic |
| Replies quoting a deleted message (`replyTo.id`) | Automatic |
| Pending mirror repairs, up to 5 | Automatic |

## Realtime Database

| Path | Meaning | Read | Write |
| --- | --- | --- | --- |
| `status/{uid}/connections/{id}` | One per open tab | Self; people sharing a conversation, unless blocked or hidden | Self |
| `status/{uid}/lastSeen` | Last disconnect time | Same, with its own visibility setting | Self |
| `prefs/{uid}` | showOnline, showLastSeen, showTyping | Self | Self |
| `typing/{cid}/{uid}` | Time of last typing signal | Conversation members | Self, if a member and typing is not hidden |
| `members/{cid}/{uid}` | Membership mirror | Nobody | Server |
| `access/{target}/{viewer}/{cid}` | Who may see whose presence | Nobody | Server |
| `blocks/{blocker}/{blocked}` | Block mirror | Nobody | Server |

Rules can check these mirrors even though clients cannot read them.

## On the device

IndexedDB database `chatwhisper-{uid}` (version 3): `drafts` (conversationId, text, updatedAt), `outbox` (id, conversationId, type, text, replyTo, attachment, createdAt, status), `wallpapers` (own pictures) and `files` (a picked, unsent attachment per conversation: at most 5, 60 MB, 7 days). Older versions upgrade by themselves. Firestore keeps its own cache separately.

`localStorage`: `cw:theme`, `cw:appearance`, `cw:appearance-sync`, `cw:sort`, `cw:push` (which account and installation this browser registered), `cw:announce` (notification requests waiting to be retried: IDs only), `cw:invite` (an invite waiting for sign-in, 2 hours), `cw:cache-owner`, and per-account markers that one-time clean-ups have run. Cache Storage: `cw-static-{build}` (app files and the offline page) and `cw-meta` (which account notifications may be shown to).
