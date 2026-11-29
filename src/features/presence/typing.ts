'use client';

import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { firebase } from '@/lib/firebase/client';
import { repairAccess } from './presence';

const REFRESH_MS = 3000;
const IDLE_MS = 4000;
export const TYPING_STALE_MS = 6000;

export const activeTypers = (entries: Record<string, number>, selfId: string, serverNow: number) =>
  Object.entries(entries).filter(([id, at]) => id !== selfId && serverNow - at < TYPING_STALE_MS).map(([id]) => id);

/** Who else is typing. Typing state lives only in the Realtime Database. */
export function useTypers(cid: string, uid: string) {
  const [typers, setTypers] = useState<string[]>([]);
  useEffect(() => {
    const { rtdb } = firebase();
    let entries: Record<string, number> = {};
    let offset = 0;
    let stop = () => {};
    let closed = false;
    let retried = false;
    const evaluate = () => {
      const next = activeTypers(entries, uid, Date.now() + offset);
      setTypers((prev) => (prev.join() === next.join() ? prev : next));
    };
    const stopOffset = onValue(ref(rtdb, '.info/serverTimeOffset'), (s) => { offset = s.val() ?? 0; });
    const listen = () => {
      stop = onValue(ref(rtdb, `typing/${cid}`), (s) => { entries = s.val() ?? {}; evaluate(); }, () => {
        if (retried || closed) return;
        retried = true;
        void repairAccess().then(() => { if (!closed) listen(); });
      });
    };
    listen();
    const timer = setInterval(evaluate, 2000);
    return () => { closed = true; stop(); stopOffset(); clearInterval(timer); setTypers([]); };
  }, [cid, uid]);
  return typers;
}

/** Throttled: at most one write every three seconds while typing. */
export function useTypingSignal(cid: string, uid: string, enabled: boolean) {
  const lastSent = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stop = useCallback(() => {
    clearTimeout(idle.current);
    if (!lastSent.current) return;
    lastSent.current = 0;
    void remove(ref(firebase().rtdb, `typing/${cid}/${uid}`)).catch(() => {});
  }, [cid, uid]);

  const signal = useCallback(() => {
    if (!enabled || !navigator.onLine) return;
    const node = ref(firebase().rtdb, `typing/${cid}/${uid}`);
    if (Date.now() - lastSent.current > REFRESH_MS) {
      lastSent.current = Date.now();
      void onDisconnect(node).remove().catch(() => {});
      void set(node, serverTimestamp()).catch(() => {});
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stop, IDLE_MS);
  }, [cid, uid, enabled, stop]);

  useEffect(() => stop, [stop]);
  return { signal, stop };
}
