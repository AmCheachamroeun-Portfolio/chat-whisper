# Deployment

The repository owner has deployed the app to Vercel. These steps describe doing it, and releasing changes. Nothing here runs by itself from a build.

If your Vercel project is connected to the GitHub repository, **pushing to the production branch deploys the site**.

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
- Consider restricting the Firebase web API key to your domains in Google Cloud, and adding Firebase App Check (not implemented here).
- Add a privacy policy and terms before inviting the public.

## Rolling back

Vercel can promote an earlier deployment. Rules are not rolled back with it: redeploy the matching rules from Git.
