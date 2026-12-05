'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button, buttonClass } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useSession } from '@/features/auth/session';
import { api } from '@/services/api';
import type { InvitePreview } from '@/types/api';
import { inviteFromAddress, keepInvite } from './pending-invite';

const message = (e: unknown) => (e instanceof Error && e.name === 'ClientError' ? e.message : 'Something went wrong. Try again.');

export function InviteScreen() {
  const status = useSession((s) => s.status);
  const router = useRouter();
  const [code] = useState(() => (typeof window === 'undefined' ? null : inviteFromAddress(window.location.hash)));
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Hold the code while signing in, then take it out of the address bar.
  useEffect(() => {
    if (!code) return;
    keepInvite(code);
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [code]);

  useEffect(() => {
    if (status !== 'ready' || !code) return;
    let current = true;
    api<InvitePreview>('/api/invites/preview', { body: { code } }).then(
      (found) => { if (current) { setPreview(found); setError(''); } },
      (e) => { if (current) setError(message(e)); },
    );
    return () => { current = false; };
  }, [status, code, attempt]);

  const leave = (to: string) => { keepInvite(null); router.replace(to); };

  if (status === 'loading') return <div className="flex justify-center py-8"><Spinner size={22} label="Loading" /></div>;

  const title = (text: string) => <h1 className="text-[24px] leading-tight font-bold">{text}</h1>;

  if (!code) {
    return (
      <div className="text-center">
        {title('No invite found')}
        <p className="mt-2 text-muted">Open the full invite link again. It may have been cut short when it was copied.</p>
        <Link href={status === 'ready' ? '/chats' : '/sign-in'} className={buttonClass('primary', 'md') + ' mt-6 w-full'}>Continue</Link>
      </div>
    );
  }

  if (status !== 'ready') {
    const step = status === 'signed-out' ? { href: '/sign-in?next=%2Finvite', label: 'Sign in to continue' }
      : status === 'unverified' ? { href: '/verify-email', label: 'Verify your email' }
      : { href: '/onboarding', label: 'Finish your profile' };
    return (
      <div className="text-center">
        {title('You’re invited to a group')}
        <p className="mt-2 text-muted">You need an account before you can see it. We’ll bring you back here on this device for the next two hours.</p>
        <Link href={step.href} className={buttonClass('primary', 'md') + ' mt-6 w-full'}>{step.label}</Link>
        {status === 'signed-out' && <Link href="/sign-up" className={buttonClass('ghost', 'md') + ' mt-2 w-full'}>Create an account</Link>}
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center">
        {title('This invite can’t be used')}
        <p role="alert" className="mt-2 text-muted">{error}</p>
        <Button className="mt-6 w-full" onClick={() => { setError(''); setPreview(null); setAttempt((n) => n + 1); }}>Try again</Button>
        <Button variant="ghost" className="mt-2 w-full" onClick={() => leave('/chats')}>Go to chats</Button>
      </div>
    );
  }

  if (!preview) return <div className="flex justify-center py-8"><Spinner size={22} label="Checking the invite" /></div>;

  return (
    <div className="flex flex-col items-center text-center">
      <Avatar name={preview.name} src={preview.avatarUrl} seed={preview.name} size={84} />
      <div className="mt-4 max-w-full [overflow-wrap:anywhere]">{title(preview.name)}</div>
      <p className="mt-1 text-[13.5px] text-faint">{preview.memberCount} {preview.memberCount === 1 ? 'member' : 'members'}</p>
      {preview.description && <p className="mt-3 max-w-full whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{preview.description}</p>}
      {preview.conversationId ? (
        <Button className="mt-6 w-full" onClick={() => leave(`/chats/${preview.conversationId}`)}>You’re a member. Open the group</Button>
      ) : (
        <>
          <p className="mt-4 text-[13px] text-faint">Members will see your name and photo, and you can read the group’s history.</p>
          <Button className="mt-4 w-full" loading={joining} onClick={async () => {
            setJoining(true);
            try {
              const { conversationId } = await api<{ conversationId: string }>('/api/invites/join', { body: { code } });
              leave(`/chats/${conversationId}`);
            } catch (e) { setError(message(e)); setJoining(false); }
          }}>Join group</Button>
        </>
      )}
      <Button variant="ghost" className="mt-2 w-full" onClick={() => leave('/chats')}>Not now</Button>
    </div>
  );
}
