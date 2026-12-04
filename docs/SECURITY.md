# Security

> The database rules and server logic have tests against Firebase emulators (`tests/emulator/`) that **have not been run**. Run `npm run test:rules` and fix any failures before relying on them.
>
> Changes to `firestore.rules` are **not deployed** by anything in this repository. For the December 2026 feature release, deploy the rules before the app (see [DEPLOYMENT.md](DEPLOYMENT.md)).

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
| Quoting the words of a deleted message | Server replaces them in existing replies; updated rules refuse new quotes of them |
| Being sent to another site after sign-in | The "return to" address must be a path on this site |
| Seeing someone's email | Stored only in the private `users` document |
| Downloading the user directory in one query | Profile queries capped at 20 (it can still be paged through) and limited to people who allow being found |
| Others seeing when you read | Your read position is in a record only you can read; the shared receipt is written only while the rule sees read receipts switched on |
| Pinning in someone else's conversation, or in a group without the role | Pins are written only by the server, which checks membership, lock state and (in groups) owner or admin |
| Opening someone else's Saved Messages | It has one member, so the membership rule applies as for any conversation |
| A removed member seeing typing or presence | The mirror is rebuilt from current membership on every change and any failure is queued for repair |
| Reaching a photo preview through a shared link | Previews are served by the app after the same membership check as the full file, with no long-lived link |
| Attaching another person's file | Rules check the media record's owner, conversation, type and size |
| Opening a file after leaving | Each new link requires current membership (issued links last 10 minutes) |
| Guessing file IDs | "Missing" and "not yours" give the same answer |
| Flooding messages | Rules require at least 300 ms between a user's sends |
| Abusing server actions | Per-user limits stored in Firestore, shared by all server instances |
| Posting in an admins-only group | Rules check the sender's role against the group's permissions |
| Guessing or stealing invite links from the database | 256-bit random secret; only its hash is stored |
| Returning after removal by using a link | A server-only removal record refuses it; only an owner or admin can add the person back |
| A link outliving its creator's authority | It stops working when the creator is no longer owner or admin, and between people who blocked each other |
| Reading a contacts-only bio | Kept in a separate document that rules open only to contacts of the owner who are not blocked |
| Forged or unwanted push notifications | Content is read from the stored message by the server; recipients' membership, blocking, muting and preview choices are applied there |
| A previous account's notification on a shared device | The worker shows names and text only to the account the push was addressed to |

## Server requests

Every handler goes through `server/http.ts`: ID token verified, email verification required (except account deletion), 16 KB body limit, schema validation, rate limit, and errors that reveal nothing internal. Account deletion also checks that the token is not revoked and that sign-in happened within 5 minutes.

Limits per user (requests / seconds): profile 20/600, username check 60/60, conversation 30/600, group 60/600, message action 60/60, block 30/600, upload signing 40/600, file link 600/600, account 5/3600, presence repair 6/600, invite management 40/600, invite preview and join 20/600, push registration 30/600, push announcement 120/60.

## Files

Allowed: JPEG, PNG, WebP, GIF images (8 MB); a fixed list of document types (10 MB); audio for voice (10 MB, 5 minutes); avatars (4 MB). HTML, SVG and executables are refused. Size is re-checked with Cloudinary after upload. File contents are **not** scanned for malware, and a file's real contents may not match its extension. The voice length limit relies on the recording app.

## Service worker

It caches build files, icons, wallpapers and a static offline page. It never stores pages, API responses, tokens, messages or attachments.

## Sessions

"Sign out everywhere" requires a sign-in within the last 5 minutes, revokes every refresh token and removes all push registrations. Other devices lose access when their current token expires, **up to an hour later**. Firebase cannot end one chosen device's session, so no device list is offered.

## Browser protections

Content Security Policy, HSTS, `nosniff`, framing denied, strict referrer, restricted permissions, `no-store` on API responses, `noindex` on private pages. Message text is rendered as text, never as HTML; only `http(s)` links become clickable.

**Trade-off:** the policy allows inline scripts, which Next.js and the theme setup need without per-request nonces. This weakens protection if an injection bug existed. To tighten it, generate a nonce in Next.js middleware (the `proxy` file) and render pages dynamically.

## Fixed in the 30 November 2026 review

Each has a unit test that fails on the earlier code. Tests needing the Firestore emulator were added but not run.

| Problem | Fix |
| --- | --- |
| A crafted sign-in link could send people to another website (open redirect) | `safeNextPath` accepts only same-site paths |
| A failed mirror update could leave a removed group member able to see presence and typing, permanently | Mirror is rebuilt from current data, retried, and queued for repair |
| A deleted message's words stayed in reply previews | Server scrubs replies; rules refuse new quotes |

## Fixed in the 2 December 2026 review

| Problem | Fix |
| --- | --- |
| Every member of a conversation could read when each other member last read it, and a query across all conversations returned the caller's records | Read positions moved into a private record; the receipt is separate and honours the new setting in the rules |
| Files in a deleted group or deleted account's conversations stayed in Cloudinary | Conversation deletion now releases its media records and files; a file still used by a forwarded copy elsewhere is kept |
| A removed member's read receipt stayed behind | Removed with the member |
| Username search could not respect "Appear in search" | The setting is `discoverable` on the public profile and the list rule requires it |
| Copy to clipboard threw an error in some browsers | A fallback is used and failure is reported |
| Text inside own-message file cards was hard to read | Contrast corrected |

Not changed, and why: the Content Security Policy still allows inline scripts (see above); typing signals follow conversation membership, not the online-status setting; and presence repair still runs on the next membership request.

## Abandoned uploads

Nothing deletes files automatically. `scripts/cleanup-uploads.mjs` is a manual tool for the owner: it lists uploads that were started but never finished (older than 48 hours), and removes them only when run with `--delete`. Finished uploads that were never sent are **not** covered, because nothing records whether a finished file is referenced. It has not been run against a real project.

```bash
node --env-file=.env.local scripts/cleanup-uploads.mjs            # preview
node --env-file=.env.local scripts/cleanup-uploads.mjs --delete   # remove what was listed
```

## Secrets

- Admin and Cloudinary secrets are read only in server code, never prefixed `NEXT_PUBLIC_`.
- `.env*` files and service-account files are ignored by Git; only `.env.example` is committed.
- Server logs record error types, not message content or keys. Development builds print full errors to your own terminal.
- Emulator mode refuses non-`demo-` projects in production builds.

## Privacy on shared devices

Signing out deletes cached messages, drafts, the unsent queue and own wallpaper pictures, and switches push off for that browser. If another tab holds the cache open, it is cleared by that tab or before a different account reads anything. Someone with access to an unlocked, signed-in device can read what is on it.

## Not provided

- **No end-to-end encryption.** The operator and cloud providers can technically access data.
- No App Check, malware scanning, content moderation, reporting tools or audit log.
- No device or session list, and no per-device sign-out.
- Push notification text passes through Google's and the browser vendor's push services. Turn off "Show message text", or use "Private notifications" on a chat, to keep it out.
- A person who blocked you can still be in a group you join by invite link; only the link creator and the owner are checked.
- Online status, last seen and read receipts are enforced by rules; typing signals follow membership.
- Blocking does not separate people inside groups they already share.
- The conversation preview text and a reply's quoted text are limited in length but not verified against the original message.
- Presence and typing depend on a server-maintained mirror. A queued repair runs on the next membership-related request, not on a timer, so stale access to those two signals (never messages) can last until then. Memberships left stale before this fix are repaired only when that conversation next changes or the browser asks for a presence repair.

## Dependency warnings

On 29 November 2026, `npm audit --omit=dev` reported 4 high-severity entries, all caused by one library: `@grpc/grpc-js` 1.9, which the Firebase web SDK pins for its Node build. The two advisories concern gRPC server and certificate features that this app does not call; the browser does not use gRPC, and server code uses a newer copy. Development tools report further warnings. Checked again on 30 November 2026 with the same result. Re-check after updating `firebase`. Do not run `npm audit fix --force`: it would downgrade Firebase to an old major version.

## Reporting

This is a portfolio project. Report problems to the repository owner privately.
