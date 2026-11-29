'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { LogoMark } from '@/components/shared/logo';
import { Spinner } from '@/components/ui/spinner';
import { useConnected } from '@/features/presence/presence';
import { useSession, type SessionStatus } from './session';

const HOME: Record<Exclude<SessionStatus, 'loading'>, string> = {
  'signed-out': '/sign-in',
  unverified: '/verify-email',
  onboarding: '/onboarding',
  ready: '/chats',
};

export function FullScreenLoading() {
  const online = useConnected();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center" role="status" aria-label="Loading ChatWhisper">
      <LogoMark size={48} />
      <Spinner size={18} />
      {!online && <p className="max-w-xs text-[14px] text-faint">You’re offline. Connect once on this device to load your account.</p>}
    </div>
  );
}

/** Renders children only in the required session state, otherwise redirects. */
export function RequireSession({ status: required, children }: { status: Exclude<SessionStatus, 'loading'>; children: ReactNode }) {
  const status = useSession((s) => s.status);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'loading' || status === required) return;
    if (status === 'signed-out') router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
    else if (status === 'ready' && required === 'signed-out') {
      const next = new URLSearchParams(window.location.search).get('next');
      router.replace(next && /^\/(?![/\\])/.test(next) ? next : HOME.ready);
    } else router.replace(HOME[status]);
  }, [status, required, router, pathname]);

  return status === required ? children : <FullScreenLoading />;
}
