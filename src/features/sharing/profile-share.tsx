'use client';

import { QrCode } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { PublicProfile } from '@/types/models';
import { QrShare } from './qr-share';

/**
 * Your own profile as a link and QR code. It is the ordinary profile address, so it
 * grants nothing extra: whoever opens it must sign in, and blocking and your privacy
 * settings apply as usual.
 */
export function ProfileShare({ profile, className }: { profile: PublicProfile; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" className={className} onClick={() => setOpen(true)}><QrCode className="size-4" aria-hidden="true" />Share your profile</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Share your profile">
        <p className="mb-4 text-center text-[14px] text-muted [overflow-wrap:anywhere]">Scan to find {profile.displayName} (@{profile.username}) on ChatWhisper.</p>
        {open && <QrShare link={`${window.location.origin}/contacts/${encodeURIComponent(profile.uid)}`} label={`QR code for @${profile.username}’s profile`} fileName={`chatwhisper-${profile.username}.png`} />}
        <p className="mt-4 text-[13px] text-faint">Anyone signed in who has this link can open your profile, even if you’re hidden from search. People you’ve blocked still can’t message you or send requests.</p>
      </Dialog>
    </>
  );
}
