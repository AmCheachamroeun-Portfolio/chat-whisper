'use client';

import { Wifi, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';

/** A quiet capsule while offline, and a brief confirmation once the connection returns. */
export function ConnectionStatus({ online }: { online: boolean }) {
  const [previous, setPrevious] = useState(online);
  const [restored, setRestored] = useState(false);
  if (previous !== online) {
    setPrevious(online);
    setRestored(online);
  }
  useEffect(() => {
    if (!restored) return;
    const timer = setTimeout(() => setRestored(false), 3200);
    return () => clearTimeout(timer);
  }, [restored]);

  const visible = !online || restored;
  return (
    <div role="status" className={visible ? 'pt-safe flex shrink-0 justify-center px-3' : 'sr-only'}>
      {visible && (
        <p className="glass-strong animate-drop mt-2 flex items-center gap-2 rounded-[18px] px-4 py-1.5 text-center text-[13px] font-medium">
          {online
            ? <><Wifi className="size-4 shrink-0 text-online" aria-hidden="true" />Back online</>
            : <><WifiOff className="size-4 shrink-0 text-danger" aria-hidden="true" />You’re offline. Messages you send will be delivered when you reconnect.</>}
        </p>
      )}
    </div>
  );
}
