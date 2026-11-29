# Security

> The database rules have tests (`tests/emulator/`) that **have not been run**. Run `npm run test:rules` and fix any failures before real people use the app.

## Principles

1. The browser is never trusted. Rules and server code check everything.
2. Everything not explicitly allowed is denied.
3. Authority (membership, roles, blocks, usernames, files) is written only by the server.

## What is enforced, and where

| Threat | Protection |
| --- | --- |
| Reading a conversation you are not in | Firestore rules require your ID in `memberIds` |
| Sending as someone else | `senderId` must equal the signed-in user |
| Changing another person's message | Only the sender may edit; reactions may change only your own entry |
| Making yourself admin | Clients cannot write roles; the server applies role rules |
| Messaging after a block | Direct conversation is locked; rules refuse new messages; new chats and group invitations are refused |
| Seeing someone's email | Stored only in the private `users` document |
| Downloading the user directory in one query | Profile queries capped at 20 (it can still be paged through) |
| Attaching another person's file | Rules check the media record's owner, conversation, type and size |
| Opening a file after leaving | Each new link requires current membership (issued links last 10 minutes) |
| Guessing file IDs | "Missing" and "not yours" give the same answer |
| Flooding messages | Rules require at least 300 ms between a user's sends |
| Abusing server actions | Per-user limits stored in Firestore, shared by all server instances |

## Server requests

Every handler goes through `server/http.ts`: ID token verified, email verification required (except account deletion), 16 KB body limit, schema validation, rate limit, and errors that reveal nothing internal. Account deletion also checks that the token is not revoked and that sign-in happened within 5 minutes.

Limits per user (requests / seconds): profile 20/600, username check 60/60, conversation 30/600, group 60/600, message action 60/60, block 30/600, upload signing 40/600, file link 600/600, account 5/3600, presence repair 6/600.

## Files

Allowed: JPEG, PNG, WebP, GIF images (8 MB); a fixed list of document types (10 MB); audio for voice (10 MB, 5 minutes); avatars (4 MB). HTML, SVG and executables are refused. Size is re-checked with Cloudinary after upload. File contents are **not** scanned for malware, and a file's real contents may not match its extension. The voice length limit relies on the recording app.

## Browser protections

Content Security Policy, HSTS, `nosniff`, framing denied, strict referrer, restricted permissions, `no-store` on API responses, `noindex` on private pages. Message text is rendered as text, never as HTML; only `http(s)` links become clickable.

**Trade-off:** the policy allows inline scripts, which Next.js and the theme setup need without per-request nonces. This weakens protection if an injection bug existed. To tighten it, generate a nonce in Next.js middleware (the `proxy` file) and render pages dynamically.

## Secrets

- Admin and Cloudinary secrets are read only in server code, never prefixed `NEXT_PUBLIC_`.
- `.env*` files and service-account files are ignored by Git; only `.env.example` is committed.
- Server logs record error types, not message content or keys. Development builds print full errors to your own terminal.
- Emulator mode refuses non-`demo-` projects in production builds.

## Privacy on shared devices

Signing out deletes cached messages, drafts and the unsent queue. If another tab holds the cache open, it is cleared by that tab or before a different account reads anything. Someone with access to an unlocked, signed-in device can read what is on it.

## Not provided

- **No end-to-end encryption.** The operator and cloud providers can technically access data.
- No App Check, malware scanning, content moderation, reporting tools or audit log.
- No device or session list.
- Blocking does not separate people inside groups they already share.
- The conversation preview text and a reply's quoted text are limited in length but not verified against the original message.
- Presence and typing depend on a server-maintained mirror; a failed removal could leave stale access to those two signals (not to messages).

## Dependency warnings

On 29 November 2026, `npm audit --omit=dev` reported 4 high-severity entries, all caused by one library: `@grpc/grpc-js` 1.9, which the Firebase web SDK pins for its Node build. The two advisories concern gRPC server and certificate features that this app does not call; the browser does not use gRPC, and server code uses a newer copy. Development tools report further warnings. Re-check after updating `firebase`. Do not run `npm audit fix --force`: it would downgrade Firebase to an old major version.

## Reporting

This is a portfolio project. Report problems to the repository owner privately.
