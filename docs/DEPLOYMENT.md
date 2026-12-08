# Deployment

The repository owner has deployed the app to Vercel. These steps describe doing it, and releasing changes. Nothing here runs by itself from a build.

If your Vercel project is connected to the GitHub repository, **pushing to the production branch deploys the site**.

## Releasing the contact workflow change (7 December 2026, evening)

Needs **no new rules, indexes or environment variables**: it works under the rules already in this repository (`firestore.rules` is unchanged). Deploy the app only, after the rules in the section below are published. Existing contacts, conversations and waiting requests are read as they are. A request sent before this release has no notification, so its recipient sees it in Contacts only; once answered or cancelled nothing is left behind. The server code and the browser code go together: an old browser talking to the new server works, because the new fields are optional.

## Releasing the 7 December 2026 fixes (read this first)

Found while trying the app on `localhost` against a real Firebase project. **Most of what looked broken was the hosted Firebase project being behind the code**, not the code itself. In plain words: the app and the database's rules are two halves of one thing. If the rules online are older than the app, the database refuses writes the new app makes, and nothing on screen says why.

**What the evidence shows.** The browser console printed `Read positions could not be loaded (permission-denied)` and messages stayed at "Not sent". The current app was run against each earlier version of `firestore.rules` in the Firebase emulator (the table is what the app does, per version of the rules):

| What the app does | 29 Nov (`1510fb0`) | 2 Dec (`343a8c9`) | 2 Dec (`03a3249`) | 5 Dec (`b2666fa`) | 5 Dec (`ce459a4`, current) |
| --- | --- | --- | --- | --- | --- |
| List my chats, read messages, search people | works | works | works | works | works |
| Read my read positions | **refused** | **refused** | works | works | works |
| Send the first message | **refused** | **refused** | works | works | works |
| Read contact requests | **refused** | **refused** | **refused** | **refused** | works |
| Hide typing (Realtime Database) | **refused** | **refused** | **refused** | **refused** | works |

Only the rules from 2 December or earlier refuse both the read positions and the first message, which is exactly what you saw. So the Firebase project is running rules from three or more versions ago. The same stale rules also refuse the contact-request list, so the app showed no requests. That cannot be confirmed from here (nothing in this repository can read your project), but nothing else fits: the same writes pass on the current rules, and a test that uses the server's own code to create the chat then sends from the browser passes too.

**1. Deploy the rules and indexes from this repository.** This is the step that fixes "Not sent". One-time setup, then three deploys. Run them from the project folder.

```
npx firebase login
npx firebase use chatwhisper-fa8f3
npx firebase deploy --only firestore:rules
npx firebase deploy --only firestore:indexes
npx firebase deploy --only database
```

| Command | What it changes | What it does not touch |
| --- | --- | --- |
| `npx firebase login` | Signs the command line in to your Google account. | Nothing in the project. |
| `npx firebase use chatwhisper-fa8f3` | Tells the command line which project to talk to (`.firebaserc` already says this, so it only confirms). | Nothing in the project. |
| `npx firebase deploy --only firestore:rules` | Replaces the security rules that guard Firestore with the contents of `firestore.rules`. Takes effect within about a minute. | Stored data. Only what each signed-in person may read or write changes. |
| `npx firebase deploy --only firestore:indexes` | Creates the indexes in `firestore.indexes.json` that are missing. Building takes a few minutes; the console shows **Building**, then **Enabled**. | Stored data. Your hand-made `publicProfiles` index is in the file, so it is kept. If the command offers to **delete** indexes that exist online but not in the file, answer **No**: this repository does not know about them. |
| `npx firebase deploy --only database` | Replaces the Realtime Database rules (online and typing indicators) with `database.rules.json`. | Stored data. |

Nothing here loosens a rule: the files are the repository's current rules, which the emulator tests check. Publish the rules and the app together (see the rollback note below): an older app build may still record read positions in a way the new rules no longer allow, so a live site still running an old build could lose its "seen" marks until it is redeployed. That combination was not tested.

To see which indexes exist online without opening the console: `npx firebase firestore:indexes` (read-only). It prints what is live; compare it with `firestore.indexes.json`.

**After deploying:** reload the app. Messages marked **Not sent** are kept on the device. Press **Retry** on them (not Discard) and they send. The red notice at the top of the app ("Some of your data can't be loaded") should be gone.

**2. Check the hosted project matches** (Firebase console):

| Where | What to look for |
| --- | --- |
| Firestore, **Rules** tab | The text contains `match /readStates/{cid}` inside `match /users/{userId}`, and the "last published" time is later than your last change to `firestore.rules`. If `readStates` is missing, the rules are old. |
| Firestore, **Indexes**, Composite | Three rows, all **Enabled**: `conversations` (`memberIds` Array-contains, `lastActivityAt` Descending), `messages` (`type` Ascending, `createdAt` Descending), `publicProfiles` (`discoverable` Ascending, `username` Ascending). Query scope **Collection** for all three. |
| Firestore, **Indexes**, Single field, Collection group | `members` field `uid`, Ascending and Descending, scope **Collection group** (used when an account is cleaned up on sign-in). |
| Realtime Database, **Rules** tab | Contains `showTyping` under `prefs`. Without it, hiding typing cannot be saved. |

**3. Existing accounts:** profiles made before the "Appear in search" setting have no `discoverable` field, and username search leaves them out. The server fills it in when the owner next signs in. For accounts that may not come back soon, run the migration yourself (nothing runs it automatically):

```bash
npm run migrate:profiles              # preview: counts only, changes nothing
npm run migrate:profiles -- --apply   # fill in the missing values
```

It reads the admin credentials from `.env.local`. Only a missing value is filled in. A value already set, including `false`, is never changed. A missing value becomes `true`, as before the setting existed, except for people who limited new chats to contacts or turned contact requests off: they get `false` and stay out of search until they switch it on. Running it again changes nothing. Try it on a staging project first if you have one.

**4. If something still does not load or send,** the app now says so: a notice at the top ("Some of your data can't be loaded"), and one console line starting `[ChatWhisper]` naming what failed, the error code and what to do. `permission-denied` means the rules online are older than the app (or the sign-in is out of date: sign out and in). `failed-precondition` means an index is missing or still building; the browser's own error text has a link that creates it.

**Not a bug, do not "fix" it:** pressing **Add contact** only saves the person in *your* contacts, and does not notify them. Requests exist only for people who limit new chats to contacts. See [SECURITY.md](SECURITY.md) and [TEST_PLAN.md](TEST_PLAN.md).

Before the release: `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator`. The last two have never run on this version; one new emulator test covers the first message in a new chat.

**Rolling back:** promote the previous deployment in Vercel. Do not roll back the rules on their own: the older rules reject the newer app's writes.

## Releasing the fixes from the 5 December 2026 testing pass

They need **no new rules, indexes or environment variables** and change no stored data in a way an earlier version cannot read. How they go out depends on what is live:

- **The completion release below is already fully deployed** (app and both rule files): only the app needs deploying.
- **It is not:** these fixes sit on top of it, so follow its steps and include them.

Before either: run `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator`, and fix failures first. Neither of the last two has run on this version.

After deploying, check with two or three test accounts: remove someone from a group and confirm they no longer see typing or presence there; delete a message with a file and confirm the file no longer opens; open the installed app or site offline and confirm it comes back by itself.

**Rolling back:** promote the previous deployment in Vercel. Left-over `mirrorRepairs` records are understood by the earlier version, and files marked `retiring` stay refused.

## Releasing the 5 December 2026 completion release

Type checked, linted (changed files) and built once without service credentials. **Not tested.**

1. Run `npm install` (one new dependency, `uqr`, which draws QR codes).
2. Run `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator`, then work through [TEST_PLAN.md](TEST_PLAN.md) on a preview deployment with a separate Firebase project. Fix failures first.
3. Fill in `src/lib/legal.ts`.
4. Review the differences in `firestore.rules` and `database.rules.json`. If any earlier release below was never deployed, this one includes its rules; deploy its indexes too.
5. At a quiet moment, deploy the app and **immediately afterwards** the rules: `npx firebase deploy --only firestore:rules,firestore:indexes,database`. No index changed in this release.
6. Optional: `node --env-file=.env.local scripts/migrate-read-positions.mjs` (preview), then with `--apply`.
7. Recommended: `npm run migrate:profiles` (preview), then `npm run migrate:profiles -- --apply`, so older accounts appear in username search without having to sign in first (see step 3 above).

Why the two must go out together:

- New app with old rules: new accounts, and anyone changing the new settings, cannot save preferences; contact requests do not load; the typing preference is refused by the old Realtime Database rules.
- New rules with an old tab still open: some long or multi-line messages may be refused until that tab reloads or accepts the update.

Optional environment variables, both off by default: `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` and `APP_CHECK_ENFORCE` (see [SECURITY.md](SECURITY.md#app-check-optional-off)). Existing data needs no migration; contacts and conversations are unchanged, and browsers upgrade their local database by themselves.

**Rolling back** the app while keeping the new rules leaves the old app subject to the second point above; redeploy the matching rules from Git with it. Files waiting to be sent stay on the device, unused, until you roll forward.

## Releasing the 5 December 2026 feature release

This release has only been linted, type checked and built without service credentials. Test it before it reaches the live site, and remember that **pushing to the production branch deploys it**.

1. On your computer run `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator`, then work through [TEST_PLAN.md](TEST_PLAN.md), ideally on a Vercel preview with a separate Firebase project. Fix failures first.
2. Review the difference in `firestore.rules`.
3. Deploy the rules **first**: `npx firebase deploy --only firestore:rules`. The new rules are written to keep accepting the old app. There are no new Firestore indexes, and `database.rules.json` did not change. If the 2 December changes below are not deployed yet, deploy their index too and wait until it is **Enabled**.
4. Optional: set up push notifications ([SETUP.md](SETUP.md) step 13) and add `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` and `NEXT_PUBLIC_FIREBASE_VAPID_KEY` in Vercel.
5. Deploy the app.
6. Optional: add a Firestore TTL policy on `pushSent`, field `expiresAt`, so old records delete themselves (needs a billing account).

Existing data needs no migration. Browsers upgrade their local database by themselves.

Check on the live site, with two accounts:

- [ ] Send a video; delete a message for yourself and another for everyone
- [ ] Mute for an hour, clear history for yourself, export a chat
- [ ] Create an invite link, join with a third account, revoke it; a removed member cannot rejoin by link
- [ ] Set a group to "Admins only" for sending; a member cannot post
- [ ] Set bio to contacts only; a stranger sees none
- [ ] Install the app; go offline and open it; deploy again and see the update prompt
- [ ] With push set up: receive with the app closed, click it, mute and receive nothing, sign out and receive nothing
- [ ] Browser console shows no Content Security Policy errors, including with push on

**Rolling back** to the earlier app with the new rules keeps messaging working, but the old app cannot show videos, shows contacts-only bios as empty, and offers actions in restricted groups that the rules then refuse. A service worker stays installed in browsers that loaded the new app; if you remove it for good, ship a `public/sw.js` that unregisters itself.

## Releasing the 2 December 2026 changes

These changes move where read positions are stored, so the app code and the rules must go out **together**. Old app code with the new rules (or the reverse) stops unread counts and read ticks working until the other half arrives, so do steps 4 and 5 back to back, at a quiet moment. Nothing loses messages either way.

1. Run `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator` on your computer. The rule tests for read receipts, pins and search visibility have **never been run**, so fix any failure before continuing.
2. Review the difference in `firestore.rules` and `firestore.indexes.json`.
3. Deploy the new index and wait until it shows as **Enabled** in the Firebase console (**Firestore → Indexes**): `npx firebase deploy --only firestore:indexes`. Username search needs it. `database.rules.json` did not change.
4. Deploy the app (push, or your usual way). No environment variables changed.
5. Deploy the rules: `npx firebase deploy --only firestore:rules`.
6. Sign in once with each existing account. Each profile gets its new "Appear in search" value (on) the first time its owner opens the app, so until then those people do not show up in username search. New accounts are fine from the start.
7. Work through "Check after deploying" below, including the checks for pins, Saved Messages, read receipts off, and "Appear in search" off.

Read positions saved the old way are moved to the new private place the first time each conversation is opened; nothing needs migrating by hand.

If you also have not deployed the 30 November rules, this deployment includes them.

## Releasing the 30 November 2026 changes (included above)

1. Run `npm run check`, `npm run test:rules` and `npm run test:e2e:emulator` on your computer.
2. Review the difference in `firestore.rules` (two additions: replies may not quote deleted words; `mirrorRepairs` is closed to browsers).
3. Deploy the rules: `npx firebase deploy --only firestore:rules`. Indexes and Realtime Database rules did not change.
4. Commit and push, or deploy the app your usual way. No environment variables changed.
5. Work through "Check after deploying" below.

The new app code works with the old rules, so the order of steps 3 and 4 is not critical; the new protection against quoting deleted words applies only after step 3.

## Before you deploy

- [ ] `npm run check` passes
- [ ] `npm run test:rules` passes
- [ ] `npm run test:e2e:emulator` passes
- [ ] [SETUP.md](SETUP.md) steps 1–12 are complete for the production project
- [ ] Rules and indexes are deployed: `npx firebase deploy --only firestore:rules,firestore:indexes,database`
- [ ] `git status` shows no `.env.local` or key files, and none are in Git history
- [ ] You accept Vercel Hobby's non-commercial restriction, or use a paid plan

## Deploy

1. Push the repository to GitHub.
2. In Vercel, **Add New → Project**, and import it. The Next.js preset works unchanged.
3. Node.js 24.x is pinned in `package.json` `engines`. `next.config.ts` bundles `firebase-admin` (`transpilePackages`), because Vercel refuses its runtime `require()` of the ESM-only `jose` (`ERR_REQUIRE_ESM`).
4. Add the environment variables (SETUP step 17).
5. Deploy.
6. Set `NEXT_PUBLIC_APP_URL` to the final address and redeploy.
7. Add the domain to Firebase **Authentication → Settings → Authorized domains**.

Choose a Vercel function region near your Firestore location to reduce delay.

## Check after deploying

Use two real accounts in two browsers.

- [ ] Sign up, verify, onboard; sign in with Google
- [ ] Send, receive, edit, delete, react, reply, forward
- [ ] Read ticks, typing, online status and last seen
- [ ] Pin a message in a direct chat, and in a group as admin (a plain member cannot); the strip jumps to it; deleting it removes the pin
- [ ] Saved Messages opens, takes text, a file and a forwarded message, and a second account cannot open it
- [ ] With read receipts off for one account, neither side sees "Read" for new messages
- [ ] With "Appear in search" off, the account no longer turns up in username search but still opens from a shared conversation
- [ ] Shared photos in a conversation's details load in pages with small previews
- [ ] Send a photo, file (including PDF) and voice message; open and download them
- [ ] A third account cannot open the conversation link
- [ ] Blocking stops messages both ways
- [ ] Group roles behave as described
- [ ] Go offline, send, reconnect: delivered exactly once
- [ ] Delete a test account
- [ ] Browser console shows no Content Security Policy errors during Google sign-in, presence and uploads

## Operating it

- Watch **Firestore → Usage** and **Realtime Database → Usage** in Firebase, and Cloudinary's dashboard.
- If you ever enable Blaze, set a budget alert first. Budget alerts notify you; they do not stop spending.
- Rotate the service account key if it may have leaked: create a new one, update Vercel, delete the old one.
- Deploy rule or index changes before (or together with) app code that depends on them.
- Consider restricting the Firebase web API key to your domains in Google Cloud, and setting up App Check ([SECURITY.md](SECURITY.md#app-check-optional-off)).
- Complete the privacy policy and terms (`src/lib/legal.ts`) before inviting the public.
- Read new reports now and then: `node --env-file=.env.local scripts/reports.mjs`. Nothing notifies you.

## Rolling back

Vercel can promote an earlier deployment. Rules are not rolled back with it: redeploy the matching rules from Git.
