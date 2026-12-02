'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { useToasts } from '@/stores/toast';
import { cn } from '@/utils/cn';

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+12px)] z-50 flex flex-col items-center gap-2 sm:left-auto sm:items-end">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn('glass-strong animate-drop pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-surface py-1.5 pr-1.5 pl-4 text-[14px]', t.tone === 'error' && '!border-danger/50')}
        >
          {t.href ? (
            <Link href={t.href} onClick={() => dismiss(t.id)} className="min-w-0 flex-1 truncate py-1.5 font-medium">{t.message}</Link>
          ) : (
            <p role={t.tone === 'error' ? 'alert' : undefined} className="flex-1 py-1.5">{t.message}</p>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="flex size-8 shrink-0 items-center justify-center rounded-full text-faint hover:bg-hover">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
