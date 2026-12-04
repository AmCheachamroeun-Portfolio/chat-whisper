'use client';

import { usePwa } from './store';

const SCRIPT = process.env.NODE_ENV === 'production' ? '/sw.js' : '/sw.js?dev=1';
const CHECK_EVERY_MS = 60 * 60_000;

let registering: Promise<ServiceWorkerRegistration> | null = null;
let applying = false;

export const supportsServiceWorker = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

function watch(registration: ServiceWorkerRegistration) {
  // "Waiting" only means an update when something older is already in charge.
  const offer = () => {
    if (registration.waiting && navigator.serviceWorker.controller) usePwa.setState({ waiting: registration.waiting, dismissed: false });
  };
  offer();
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', offer);
  });
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < CHECK_EVERY_MS) return;
    checked = Date.now();
    void registration.update().catch(() => {});
  });
}

/** Registers once; later calls share the result. */
export function ensureServiceWorker(): Promise<ServiceWorkerRegistration> {
  registering ??= navigator.serviceWorker.register(SCRIPT, { scope: '/', updateViaCache: 'none' })
    .then((registration) => {
      watch(registration);
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) window.location.reload(); });
      return registration;
    })
    .catch((error) => { registering = null; throw error; });
  return registering;
}

/** Switches to the waiting version and reloads. Only ever on request. */
export function applyUpdate() {
  const { waiting } = usePwa.getState();
  if (!waiting) return;
  applying = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

/** Tells the worker whose notifications it may show in full. null means nobody. */
export async function tellWorkerUser(uid: string | null) {
  if (!supportsServiceWorker()) return;
  const registration = await navigator.serviceWorker.getRegistration('/').catch(() => undefined);
  for (const worker of [registration?.active, registration?.waiting]) worker?.postMessage({ type: 'USER', uid });
}
