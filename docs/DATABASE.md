# Database

Types: `src/types/models.ts`. Rules: `firestore.rules`, `database.rules.json`. "Server" below means only server code can write.

## Firestore

| Path | Fields | Read | Write |
| --- | --- | --- | --- |
| `users/{uid}` | email, preferences, createdAt | Self | Self may change only `preferences`; server creates |
| `users/{uid}/conversationStates/{cid}` | pinned, muted, archived, markedUnread | Self | Self |
| `users/{uid}/contacts/{id}` | addedAt | Self | Self (create, delete) |
| `users/{uid}/blockedUsers/{id}` | createdAt | Self | Server |
| `users/{uid}/notifications/{id}` | type, conversationId, conversationName, actorId, read, createdAt | Self | Server creates; self marks read or deletes |
| `publicProfiles/{uid}` | username, displayName, bio, avatarUrl, avatarMediaId, createdAt | Verified users (queries capped at 20) | Server |
| `usernames/{name}` | uid | Server | Server |
| `conversations/{cid}` | type, memberIds, participants, createdBy, name, description, avatarUrl, avatarMediaId, locked, messageCount, lastMessage, lastActivityAt, createdAt | Members | Server; members update the summary together with a message |
| `conversations/{cid}/members/{uid}` | uid, role, joinedAt, readCount, lastReadAt, lastSentAt | Conversation members; own records anywhere | Server; self updates read position and send time |
| `conversations/{cid}/messages/{mid}` | senderId, type, text, createdAt, editedAt, deletedAt, replyTo, forwarded, attachment, reactions, system | Members | Create, edit and react by rules; delete, forward and system messages by server |
| `media/{id}` | ownerId, purpose, kind, conversationId, publicId, resourceType, deliveryType, name, mime, bytes, format, width, height, url, status, createdAt | Server | Server |
| `rateLimits/{uid_action}` | windowStart, count, expiresAt | Server | Server |
| `mirrorRepairs/{cid}` | uids, requestedAt | Server | Server (written only when a mirror update fails) |

Notification types: `group_added`, `group_removed`, `role_changed`, `ownership`. Message types: `text`, `image`, `file`, `voice`, `system`.

### Design choices

- **Direct conversation ID** is `d_{smallerUid}_{largerUid}`, so two people cannot have two direct chats.
- **Usernames** are unique because each is its own document, claimed in a transaction.
- **No unbounded lists.** `memberIds` is capped at 50; reactions hold at most one entry per member; messages are separate documents.
- **Timestamps** come from the server.
- **Deleting a message** blanks its content and keeps a marker, so order and replies stay stable. Replies quoting it have their copied words replaced with "Message deleted".

### Queries and indexes

| Query | Index |
| --- | --- |
| My conversations: `memberIds` contains me, newest first, 40 per page | Composite `memberIds` + `lastActivityAt` |
| Shared photos or files: `type` equals, newest first, 24 | Composite `type` + `createdAt` |
| My read positions: all `members` where `uid` is me, up to 500 | Collection-group index on `members.uid` |
| Messages newest first, 30 per page | Automatic |
| Username prefix search, up to 20 | Automatic |
| Notifications newest first, 30 | Automatic |
| Media records sharing a file (before deleting it) | Automatic |
| Replies quoting a deleted message (`replyTo.id`) | Automatic |
| Pending mirror repairs, up to 5 | Automatic |

## Realtime Database

| Path | Meaning | Read | Write |
| --- | --- | --- | --- |
| `status/{uid}/connections/{id}` | One per open tab | Self; people sharing a conversation, unless blocked or hidden | Self |
| `status/{uid}/lastSeen` | Last disconnect time | Same, with its own visibility setting | Self |
| `prefs/{uid}` | showOnline, showLastSeen | Self | Self |
| `typing/{cid}/{uid}` | Time of last typing signal | Conversation members | Self, if a member |
| `members/{cid}/{uid}` | Membership mirror | Nobody | Server |
| `access/{target}/{viewer}/{cid}` | Who may see whose presence | Nobody | Server |
| `blocks/{blocker}/{blocked}` | Block mirror | Nobody | Server |

Rules can check these mirrors even though clients cannot read them.

## On the device

IndexedDB database `chatwhisper-{uid}`: `drafts` (conversationId, text, updatedAt) and `outbox` (id, conversationId, type, text, replyTo, attachment, createdAt, status). Firestore keeps its own cache separately. `localStorage` holds the theme, appearance choices and which account owns the cache.
