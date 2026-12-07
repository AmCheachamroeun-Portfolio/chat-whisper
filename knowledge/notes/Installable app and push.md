# Installable app and push

## Service worker

`public/sw.js` (not in the graph; open it directly) caches only build files, artwork and `public/offline.html` with `offline.js`. **Never** pages, API responses or attachments. [[app · sw-version · route.ts|sw-version]] names the build. The offline page asks the server before reloading, a limited number of times, because "online" can fire too early ([[tests · unit · offline-page.test.ts]]). Updates wait for the person: [[features · pwa · pwa-client.tsx|pwa-client]], [[features · pwa · service-worker.ts|service-worker]], settings in [[features · pwa · app-settings.tsx|app-settings]].

## Push (optional)

1. [[features · notifications · push.ts|client push]] registers this browser's installation ID.
2. After a message is stored, the sender's app calls `/api/push/notify`, retrying briefly from a small local queue (forwarding does it on the server).
3. [[server · services · push.ts|push service]] re-reads the message, applies membership, block, mute and preview choices, and sends data only.
4. The worker shows it only for the signed-in account it was addressed to. Safari gets a quiet notice even with a window open, because it drops subscriptions for invisible pushes. Delivery is best effort.

Needs `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` and `NEXT_PUBLIC_FIREBASE_VAPID_KEY` ([[docs · SETUP]] step 13). Not yet tried against real Firebase Cloud Messaging.

Related: [[Privacy and visibility]], [[Messaging]]
