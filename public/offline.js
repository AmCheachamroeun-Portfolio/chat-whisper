/*
 * Loads the screen that failed once the server can be reached again.
 *
 * "online" only means the device has a network. It can fire before the server is
 * reachable, and it doesn't fire a second time, so the server is asked first and
 * asked again a few times, further apart each time. The count is kept across
 * reloads, so a screen that keeps failing is not reloaded for ever.
 */
const WAITS = [500, 1000, 2000, 4000, 8000, 16000];
const KEY = 'cw-offline-retry';
let timer;

function recall() {
  try {
    const held = JSON.parse(sessionStorage.getItem(KEY));
    return held && Date.now() - held.at < 60000 ? held.tries : 0;
  } catch { return 0; }
}

/* False when nothing can be remembered, in which case the page waits to be asked. */
function remember(tries) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ tries, at: Date.now() }));
    return true;
  } catch { return false; }
}

function attempt(tries) {
  clearTimeout(timer);
  if (tries >= WAITS.length || !navigator.onLine) return;
  timer = setTimeout(async () => {
    try {
      // Only a GET is answered by the service worker, so this asks the server itself.
      await fetch(window.location.href, { method: 'HEAD', cache: 'no-store' });
    } catch {
      attempt(tries + 1);
      return;
    }
    if (remember(tries + 1)) window.location.reload();
  }, WAITS[tries]);
}

window.addEventListener('online', () => attempt(0));
attempt(recall());
