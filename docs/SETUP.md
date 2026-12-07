# Setup

This guide connects ChatWhisper to services **you** create. Nothing is created for you and no real keys are in the repository.

Console menus change over time. If a label differs slightly, look for the closest match. Limits and prices below were checked on 29 November 2026; confirm them before relying on them.

## Costs first

| Service | Free tier | When you pay |
| --- | --- | --- |
| Firebase (Spark plan) | No payment method needed. Firestore: 50,000 reads, 20,000 writes and 20,000 deletes per day, 1 GiB stored. Realtime Database: 100 simultaneous connections, 1 GB stored, about 10 GB downloaded per month. | Only if you upgrade to Blaze (pay as you go). On Spark, a product that exceeds its quota stops working until the quota resets. |
| Firebase Auth email limits (Spark) | About 1,000 verification and 150 password reset emails per day | Higher limits need billing |
| Cloudinary (Free) | 25 credits per month (about 1 credit per 1 GB stored or delivered, or 1,000 image transformations); 500 Admin API calls per hour; per-file size limits apply | Upgrade for more |
| Vercel (Hobby) | Free for **personal, non-commercial** use | Commercial use needs a paid plan |

You do not need to enable billing to run this project. See [PERFORMANCE.md](PERFORMANCE.md) for what uses up the quota.

Official pages: <https://firebase.google.com/pricing>, <https://firebase.google.com/docs/auth/limits>, <https://cloudinary.com/pricing>, <https://vercel.com/docs/plans/hobby>.

## 1. Create a Firebase project

1. Open <https://console.firebase.google.com> and choose **Create a project**.
2. Pick a name. Google Analytics is not used; you can turn it off.

## 2. Create the Realtime Database

Do this **before** registering the web app, so the app's configuration includes the database address.

1. Open **Realtime Database** → **Create database**.
2. Choose a location near your users.
3. Choose **locked mode**. You will deploy this project's rules in step 8.
4. Copy the database URL shown at the top (it ends in `firebaseio.com` or `firebasedatabase.app`).

## 3. Register the web app and copy its values

1. **Project settings** (gear icon) → **General** → **Your apps** → web icon `</>`.
2. Give it a nickname. Firebase Hosting is not needed.
3. Copy these from the configuration shown:

| Firebase value | Variable |
| --- | --- |
| `apiKey` | `NEXT_PUBLIC_FIREBASE_API_KEY` |
| `authDomain` | `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `NEXT_PUBLIC_FIREBASE_PROJECT_ID` |
| `appId` | `NEXT_PUBLIC_FIREBASE_APP_ID` |
| `databaseURL` (or the URL from step 2) | `NEXT_PUBLIC_FIREBASE_DATABASE_URL` |

These identify your project and are meant to be public. Security comes from the rules, not from hiding them.

## 4. Turn on sign-in methods

**Authentication** → **Get started** → **Sign-in method**:

1. Enable **Email/Password** (leave "email link" off).
2. Enable **Google** and choose a support email.

The app requires a verified email address before anyone can use it. You can edit the email wording under **Authentication → Templates**.

## 5. Authorized domains

**Authentication → Settings → Authorized domains** lists the websites allowed to sign people in. Keep `localhost` for development (add it if missing). After deploying, add your production domain, for example `your-app.vercel.app`.

## 6. Create Cloud Firestore

**Firestore Database** → **Create database** → Standard edition, default database, **production mode**, and a location. The location cannot be changed later.

## 7. Install the Firebase command line tool

It is already a development dependency:

```bash
npm install
npx firebase login
npx firebase use --add      # choose your project, give it an alias such as "production"
```

## 8. Deploy the Firestore rules, Realtime Database rules and indexes

Rules decide who can read and write. **Indexes** let the database answer the app's queries. The app will not work without all three.

```bash
npx firebase deploy --only firestore:rules,firestore:indexes,database
```

Or one at a time:

```bash
npx firebase deploy --only firestore:rules
npx firebase deploy --only database
npx firebase deploy --only firestore:indexes
```

Indexes can take a few minutes to build. Check **Firestore → Indexes**. Never replace the rules with open ("allow read, write: if true") rules.

Before deploying, run `npm run test:rules` on your computer (needs Java 21+). These tests have not been run yet in the environment that wrote them.

## 9. Server (Admin) credentials

The server needs its own key to perform trusted actions. **This key can do anything in your project. Never commit it, share it or put it in a `NEXT_PUBLIC_` variable.**

1. **Project settings → Service accounts → Generate new private key**. A JSON file downloads.
2. Copy three values:

| JSON field | Variable |
| --- | --- |
| `project_id` | `FIREBASE_ADMIN_PROJECT_ID` |
| `client_email` | `FIREBASE_ADMIN_CLIENT_EMAIL` |
| `private_key` | `FIREBASE_ADMIN_PRIVATE_KEY` |

3. Delete the JSON file, or keep it outside the project folder.

In `.env.local`, wrap the private key in double quotes and keep the `\n` sequences exactly as they appear in the JSON. The app converts them to real line breaks.

## 10. Cloudinary (photos, files, voice and profile pictures)

Optional. Without it, text messaging works and uploads show a "not configured" message.

1. Create an account at <https://cloudinary.com>.
2. In the console, open **Settings → API Keys** and copy:

| Cloudinary value | Variable |
| --- | --- |
| Cloud name | `CLOUDINARY_CLOUD_NAME` |
| API key | `CLOUDINARY_API_KEY` |
| API secret | `CLOUDINARY_API_SECRET` |

All three stay on the server.

## 11. Secure uploads

No upload preset is needed. For every file the server checks that you may upload it, then signs that one upload. **Do not create unsigned upload presets** for this app.

## 12. Private delivery

Message attachments are uploaded with Cloudinary's `authenticated` delivery type, so the normal public address does not work. When a member opens a file, the server checks membership and returns a download link that expires after 10 minutes. Anyone who gets that link within those 10 minutes can use it.

Profile and group photos are deliberately public.

**PDF and ZIP files:** free Cloudinary accounts block their delivery by default. If you want people to share them, turn on **Settings → Security → Allow delivery of PDF and ZIP files**.

**Test this yourself** after configuring: send a photo, a voice message and a PDF; confirm each opens for a member, and that a signed-out browser cannot open the asset's plain Cloudinary address. This has not been verified against a real account. If your plan does not support a behaviour, attachments will fail to open rather than become public.

## 13. Push notifications (optional)

Delivers notifications when ChatWhisper is closed. Firebase Cloud Messaging has no charge. Skip this and everything else works; the setting will say it is not set up.

1. In the Firebase console open **Project settings → Cloud Messaging**.
2. Check that **Firebase Cloud Messaging API (V1)** is enabled.
3. Copy the **Sender ID** into `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`.
4. Under **Web configuration → Web Push certificates**, choose **Generate key pair**, and copy the public key into `NEXT_PUBLIC_FIREBASE_VAPID_KEY`. Never copy the private key anywhere.
5. If you restricted the web API key in Google Cloud, also allow the **FCM Registration API** and **Firebase Installations API**.
6. The server sends with the service account from step 9; no other key is needed.
7. Add both variables in Vercel (step 17) and redeploy.

Then, in the app: **Settings → Notifications → Push notifications on this device**. On iPhone and iPad (iOS 16.4 or later) the app must first be added to the home screen. Push is switched off in emulator mode. **It has not been tried against a real project.**

## 14. Create `.env.local`

```bash
cp .env.example .env.local
```

Replace every `YOUR_…` placeholder. `.env.local` is ignored by Git; check with `git status` that it never appears.

| Variable | Where it comes from |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` locally; your `https://` address in production |
| `NEXT_PUBLIC_FIREBASE_*` | Step 3 |
| `FIREBASE_ADMIN_*` | Step 9 |
| `CLOUDINARY_*` | Step 10 |
| `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` | Optional, App Check ([SECURITY.md](SECURITY.md#app-check-optional-off)). Leave the placeholder to keep it off |
| `APP_CHECK_ENFORCE` | Keep `false` until real traffic verifies |
| `NEXT_PUBLIC_USE_FIREBASE_EMULATORS` | Keep `false` |

## 15. Run locally

```bash
npm run dev
```

Open <http://localhost:3000>, create an account, click the link in the verification email, and choose a username. Use a second browser profile to create another account and chat between them.

## 16. Local emulators

Emulators are stand-ins that run on your computer, so you can develop and test without touching real data. They need Java 21+ and download once from Google.

```bash
npm run emulators       # Auth 9099, Firestore 8080, Realtime Database 9000, plus a local dashboard
npm run seed            # fictional demo accounts and conversations
npm run dev:emulator    # the app, pointed at the emulators
```

`dev:emulator` supplies its own placeholder settings and the project ID `demo-chatwhisper`. Verification emails are not sent; the emulator terminal prints the link. The seed script refuses to run against a real project.

## 17. Vercel environment variables

In your Vercel project: **Settings → Environment Variables**. Add every variable from step 14 except `NEXT_PUBLIC_USE_FIREBASE_EMULATORS` (or set it to `false`). Never set any `*_EMULATOR_HOST` variable.

- For the private key, paste the value. Both real line breaks and `\n` sequences work, with or without surrounding quotes.
- `NEXT_PUBLIC_` values are fixed at build time: redeploy after changing them.
- Consider using a separate Firebase project for preview deployments.

## 18. Production preparation

Follow [DEPLOYMENT.md](DEPLOYMENT.md).

Before inviting anyone else, fill in your name, contact, data region, governing law, minimum age and effective date in `src/lib/legal.ts`, and have the `/privacy` and `/terms` wording checked for where you operate. Until every field is filled, both pages show a "Draft" notice and ask search engines not to list them.

Optional: to delete old records automatically, add Firestore **TTL policies** on collection groups `rateLimits` and `pushSent`, field `expiresAt`. TTL deletes require billing to be enabled; without it the records simply remain (one small document per user per action type).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "Connect Firebase to continue" | A `NEXT_PUBLIC_FIREBASE_*` value is missing or still a placeholder. Restart after editing. |
| "This feature is not configured on the server yet" | An Admin or Cloudinary variable is missing. The server log names it. |
| "Couldn't load your chats" | Rules or indexes not deployed, or indexes still building. |
| Search says "isn't working right now" | A database index is missing or still building. The browser console has a `[ChatWhisper]` line and a link to create it; or deploy `firestore.indexes.json`. |
| Pressing Send does nothing, or the chat keeps loading | The hosted Firestore rules are older than the app. Deploy them (`npx firebase deploy --only firestore:rules`); the console shows `permission-denied`, and a notice at the top of the app says some data can't be loaded. |
| Google sign-in fails | Domain not authorized, or provider not enabled. |
| Online or typing status never appears | Realtime Database rules not deployed, or wrong database URL. |
| PDFs will not open | Step 12, PDF and ZIP setting. |
