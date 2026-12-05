/*
 * ChatWhisper service worker. It does three things:
 *   1. keeps the app's own code and artwork, so it starts quickly;
 *   2. shows a plain offline page when a screen can't be loaded;
 *   3. displays push notifications and opens the conversation when one is tapped.
 *
 * It never stores API responses, pages, tokens, messages or files. Anything not
 * listed in isAsset() goes straight to the network and is not touched.
 */
/* global importScripts, clients */
try { importScripts('/sw-version'); } catch { /* an unversioned cache is still safe: build files have unique names */ }

const VERSION = self.CW_BUILD || 'local';
const PREFIX = 'cw-static-';
const CACHE = PREFIX + VERSION;
const META = 'cw-meta';
const OFFLINE = '/offline.html';
const ESSENTIAL = [OFFLINE, '/offline.js', '/icon.svg', '/icons/icon-192.png'];
const MAX_ENTRIES = 220;
/** On a development server file names are reused, so nothing is cached there. */
const DEVELOPMENT = new URL(self.location.href).searchParams.has('dev');

const isAsset = (path) =>
  path.startsWith('/_next/static/') || path.startsWith('/icons/') || path.startsWith('/wallpapers/') || path === '/icon.svg' || path === '/offline.js';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ESSENTIAL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await clients.claim();
  })());
});

async function assetResponse(request) {
  const cache = await caches.open(CACHE);
  const held = await cache.match(request);
  if (held) return held;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone()).catch(() => {});
    const keys = await cache.keys();
    // The essentials are never dropped; otherwise the oldest entries go first.
    const optional = keys.filter((k) => !ESSENTIAL.includes(new URL(k.url).pathname));
    await Promise.all(optional.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((k) => cache.delete(k)));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Always the live page. Pages are never saved.
    event.respondWith(fetch(request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
  } else if (!DEVELOPMENT && isAsset(url.pathname)) {
    event.respondWith(assetResponse(request));
  }
});

/* ── Which account this browser belongs to, so a stale notification stays private ── */
async function rememberUser(uid) {
  await (await caches.open(META)).put('/__user', new Response(typeof uid === 'string' ? uid : ''));
}
async function currentUser() {
  const held = await (await caches.open(META)).match('/__user');
  return held ? held.text() : '';
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'USER') event.waitUntil(rememberUser(data.uid));
});

/* ── Push ─────────────────────────────────────────────────────────────── */
const CONVERSATION = /^[A-Za-z0-9_-]{1,128}$/;
const REQUIRES_NOTICE = /AppleWebKit/.test(self.navigator.userAgent) && !/Chrome|Chromium|Android/.test(self.navigator.userAgent);

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let data = {};
    try { data = event.data.json().data || {}; } catch { /* an unreadable push still shows the generic notice */ }
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const looking = windows.some((w) => w.visibilityState === 'visible');
    // Someone looking at ChatWhisper is told by the app itself. Safari is the
    // exception: it withdraws a subscription whose pushes show nothing.
    if (looking && !REQUIRES_NOTICE) return;
    const user = await currentUser().catch(() => '');
    // Names and text are shown only to the account they were sent to.
    const theirs = user !== '' && user === data.recipient;
    const cid = theirs && CONVERSATION.test(data.conversationId || '') ? data.conversationId : null;
    await self.registration.showNotification(theirs && data.title ? data.title : 'ChatWhisper', {
      body: theirs && data.body ? data.body : 'You have a new message',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: cid || 'chatwhisper',
      renotify: !looking,
      silent: looking,
      data: { path: cid ? '/chats/' + cid : '/chats' },
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.path) || '/chats';
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Only a window already inside the signed-in app can be moved without reloading it.
    const open = windows.find((w) => /^\/(chats|settings|contacts|notifications)(\/|$)/.test(new URL(w.url).pathname));
    if (open) {
      await open.focus();
      open.postMessage({ type: 'OPEN', path });
    } else {
      await clients.openWindow(path);
    }
  })());
});
