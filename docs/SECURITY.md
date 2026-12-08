# Security

> The database rules and server logic have tests against Firebase emulators (`tests/emulator/`) that **have not been run**. Run `npm run test:rules` and fix any failures before relying on them.
>
> Changes to `firestore.rules` and `database.rules.json` are **not deployed** by anything in this repository. For the completion release, deploy the app and both rule files together (see [DEPLOYMENT.md](DEPLOYMENT.md)).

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
| Writing a false conversation preview or reply quotation | Rules compare both with the stored message: same sender and type, and the text (or the start of a long one) |
| Opening a chat with someone who only accepts contacts | Server refuses the new conversation or group addition; they can only be asked |
| Reading or forging contact requests | Only the two people named can read one; only the server writes them |
| Faking that a contact request was accepted, or being marked as connected | `connected` and the outcome of a request are written only by the server; the rules let a browser create a contact with `addedAt` alone |
| Reading reports | No signed-in account can read or write them; the owner uses a script with Admin credentials |
| Others reading your receipts after you switched them off, or reading theirs | Rules refuse reads of other members' receipts to someone who doesn't share; a server call removes ones already written |
| Showing typing when you hid it | Realtime Database rules refuse the write |
| Quoting the words of a deleted message | Server replaces them in existing replies; updated rules refuse new quotes of them |
| Being sent to another site after sign-in | The "return to" address must be a path on this site |
| Seeing someone's email | Stored only in the private `users` document |
| Downloading the user directory in one query | Profile queries capped at 20 (it can still be paged through) and limited to people who allow being found |
| Others seeing when you read | Your read position is in a record only you can read; the shared receipt is written only while the rule sees read receipts switched on |
| Pinning in someone else's conversation, or in a group without the role | Pins are written only by the server, which checks membership, lock state and (in groups) owner or admin |
| Opening someone else's Saved Messages | It has one member, so the membership rule applies as for any conversation |
| A removed member seeing typing or presence | The mirror is rebuilt from current membership on every change. A removal records the mirror work in the same transaction, and any failure stays queued for repair |
| Reaching a photo preview through a shared link | Previews are served by the app after the same membership check as the full file, with no long-lived link |
| Opening the file of a deleted message | The record is set aside (`retiring`) in the same transaction as the deletion, so no new link is issued even if the removal fails |
| Joining or creating a group before finishing a profile | Server refuses |
| A name forging lines in a text export | Names and file names are kept to one line; every line of a message is indented under its sender |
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

Limits per user (requests / seconds): profile 20/600, username check 60/60, conversation 30/600, group 60/600, message action 60/60, block 30/600, upload signing 40/600, file link 600/600, account 5/3600, presence repair 6/600, invite management 40/600, invite preview and join 20/600, push registration 30/600, push announcement 120/60, contact requests 30/600, reports 10/3600.

## Contact requests

A request is one document per direction, and its notification has one fixed ID per sender, so repeats add nothing and never notify twice. Only the person asked can accept or decline, and only the sender can cancel; the recipient's notification can be marked read or dismissed by them, but its outcome is written only by the server. Blocking either way refuses it with the same wording and removes anything pending. A declined sender is not told and cannot ask again for 30 days. At most 50 can be waiting. Existing contacts and conversations are unaffected, and "Who can start a chat with you" does not apply to them or to invite links.

## Reports

Filed only through the server, one per reporter and target, 10 per hour. For a message the server checks that the reporter belongs to the conversation, and copies that message's text, file name and time; for a person it copies the public profile. Nothing else from the conversation is copied. The owner reviews them with `scripts/reports.mjs`; its output contains reported content. There is no automated moderation, no response promise, and no in-app admin screen.

## Invite links and QR codes

QR codes are drawn in the browser; no QR service sees the link. A code is the link: anyone who photographs it can use it within its limits. A profile code holds only the profile address, which still requires sign-in and respects blocking. An invite waiting for sign-in is kept in `localStorage` for up to two hours and cleared on sign-out or when a different account signs in.

## App Check (optional, off)

App Check asks Google reCAPTCHA Enterprise to vouch that requests come from your web app. It adds to sign-in and rules and replaces neither.

1. Check current reCAPTCHA Enterprise pricing. When this was written (December 2026) there was a free monthly quota of 10,000 assessments, with charges beyond it, which needs billing set up.
2. Create a score-based website key for your domain and register the web app under Firebase **App Check** with the reCAPTCHA Enterprise provider.
3. Set `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` and redeploy. The browser now attaches tokens, and the Content Security Policy admits reCAPTCHA.
4. Watch the App Check metrics until your real traffic shows as verified.
5. Only then, if you choose, set `APP_CHECK_ENFORCE=true` (this app's API) and switch on enforcement per Firebase product in the console. Nothing in this repository enforces it for you.

No debug token support is set up, so local development against an enforced real project would be refused; emulator mode ignores App Check. It has not been tried against a real project.

## Files

Allowed: JPEG, PNG, WebP, GIF images (8 MB); a fixed list of document types (10 MB); audio for voice (10 MB, 5 minutes); avatars (4 MB). HTML, SVG and executables are refused. Size is re-checked with Cloudinary after upload. File contents are **not** scanned for malware, and a file's real contents may not match its extension. The voice length limit relies on the recording app.

## Service worker

It caches build files, icons, wallpapers and a static offline page. It never stores pages, API responses, tokens, messages or attachments.

## Fixed in the 5 December 2026 testing pass

No critical or high severity problem in the app was confirmed. Not yet deployed. Each fix has a unit test; the matching emulator tests are written but have not run.

| Severity | Problem | Fix |
| --- | --- | --- |
| Medium | If the server stopped between removing a member and updating the mirror, nothing remembered the work, so typing and presence stayed visible to them | The repair is queued in the removal, leave and account deletion transactions |
| Medium | If clean-up was interrupted after a message was deleted, its file could still be opened | The file's record is set aside in the deletion transaction |
| Low | Text exports could be given fake lines through line breaks in names | Line breaks are removed from names and file names |
| Low | An account without a profile could create or join a group by calling the server directly | Both require a profile |
| Low | One repair that kept failing could hold back the others; mirror repair read only 200 of a person's blocks | Repairs are completed one by one; all blocks are read |
| Low | A file could be revived by finishing its upload during clean-up, or forwarded while unfinished; the clean-up script had a similar race | State is re-checked in a transaction; only `ready` files can be forwarded |
| Low | If the previous account's cache could not be cleared at sign-in, it could still be read | That visit avoids the saved cache and tries again next time |

## Fixed in the 5 December 2026 completion review

Some of the server behaviour here gained unit tests in the testing pass above. The rule changes are still untried against the emulator.

| Problem | Fix |
| --- | --- |
| A modified app could write a misleading conversation preview or reply quotation | Rules check both against the stored message |
| Old revoked invite links could hide live ones from managers and get past the limit of 10 active links | Only unexpired links are read; revoking ends a link's time |
| Two simultaneous requests could create more invite links than allowed | Creation is a transaction |
| Turning read receipts off left earlier receipts readable | Reads are refused by rules and old receipts removed |
| Read positions in conversations outside the loaded list stayed visible to members | One-time clean-up at sign-in, and an owner script |
| A message delivered while the app was closing could miss its notification request | The queue re-announces it on recovery; requests are retried briefly |
| A database error while claiming a notification was treated as "already sent", and a failed send could not be retried | Only a true duplicate counts; the claim is released when nothing was delivered |
| Edits and deletions did not reach older pages that had been read once | Bounded change listeners cover them |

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

Nothing deletes files automatically. `scripts/cleanup-uploads.mjs` is a manual tool for the owner and only lists unless run with `--delete`:

```bash
node --env-file=.env.local scripts/cleanup-uploads.mjs                           # unfinished uploads, older than 48 hours
node --env-file=.env.local scripts/cleanup-uploads.mjs --unreferenced            # finished, but nothing points to them, older than 60 days
node --env-file=.env.local scripts/cleanup-uploads.mjs --unreferenced --delete   # remove what was listed
```

For unreferenced uploads it checks messages, profile photos and group photos, marks a record `retiring` (refusing new uses), checks again, and keeps a file another record shares. Unfinished uploads are also set aside before removal, so one being completed at that moment is not removed. With `--unreferenced` it also picks up files of deleted messages whose removal was interrupted, once they are old enough. The age cannot be set below 35 days, because an unsent message can wait on a device for 30. **It has not been run against a real project.** Take a Firestore export and read the preview first; a file removed from Cloudinary cannot be restored.

## Secrets

- Admin and Cloudinary secrets are read only in server code, never prefixed `NEXT_PUBLIC_`.
- `.env*` files and service-account files are ignored by Git; only `.env.example` is committed.
- Server logs record error types, not message content or keys. Development builds print full errors to your own terminal.
- Emulator mode refuses non-`demo-` projects in production builds.

## Privacy on shared devices

Signing out deletes cached messages, drafts, the unsent queue, files waiting to be sent and own wallpaper pictures, and switches push off for that browser. If another tab holds the cache open, it is cleared by that tab or before a different account reads anything. Someone with access to an unlocked, signed-in device can read what is on it.

## Not provided

- **No end-to-end encryption.** The operator and cloud providers can technically access data.
- App Check is optional and off. No malware scanning, automated content moderation or audit log.
- No device or session list, and no per-device sign-out.
- Push notification text passes through Google's and the browser vendor's push services. Turn off "Show message text", or use "Private notifications" on a chat, to keep it out.
- A person who blocked you can still be in a group you join by invite link; only the link creator, the owner and admins are checked.
- Blocking does not separate people inside groups they already share.
- A stored reply quotation is not updated when the original is edited, and replies created before the new rules are deployed were never checked.
- Presence and typing depend on a server-maintained mirror. A queued repair runs after a later server request, not on a timer, so stale access to those two signals (never messages) can last until then. Memberships left stale before these fixes are repaired only when that conversation next changes or the browser asks for a presence repair.
- When a deleted message's file is removed and Cloudinary refuses after the record is already gone, the stored file is left behind. No link to it can be issued, but it still uses storage.
- A private file link that was already issued works until it expires (up to 10 minutes), even if the message is deleted meanwhile.
- The 16 KB request limit is counted in characters, so a body in some scripts can be larger in bytes.

## Dependency warnings

On 29 November 2026, `npm audit --omit=dev` reported 4 high-severity entries, all caused by one library: `@grpc/grpc-js` 1.9, which the Firebase web SDK pins for its Node build. The two advisories concern gRPC server and certificate features that this app does not call; the browser does not use gRPC, and server code uses a newer copy. Development tools report further warnings. Checked again on 30 November and 5 December 2026 with the same production result.

On 5 December the full audit also listed development-only entries: `@firebase/rules-unit-testing` and `tar` (through `firebase-tools`), plus moderate warnings in the same tool chain. The `tar` fix needs version 8, outside what those tools accept, so it was not forced. A newer major of `firebase` (13) existed and `@firebase/firestore` still depended on the same gRPC line, so upgrading would not clear the warning. In the testing pass the lock file moved `websocket-driver` from 0.8.2 to 0.8.3, clearing one high-severity warning; `npm audit` then listed 19 entries (13 moderate, 6 high), 4 of the high ones in production dependencies. Re-check after updating `firebase`. Do not run `npm audit fix --force`: it would downgrade Firebase to an old major version.

## Reporting

This is a portfolio project. Report problems to the repository owner privately.
