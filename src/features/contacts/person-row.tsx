'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Highlight } from '@/features/conversations/conversation-row';
import type { PublicProfile } from '@/types/models';

export function PersonRow({ profile, query = '', trailing, subtitle, href }: {
  profile: PublicProfile;
  query?: string;
  trailing?: ReactNode;
  subtitle?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <Avatar name={profile.displayName} src={profile.avatarUrl} seed={profile.uid} size={40} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium"><Highlight text={profile.displayName} query={query} /></span>
        <span className="block truncate text-[13px] text-faint">{subtitle ?? <>@<Highlight text={profile.username} query={query.replace(/^@/, '')} /></>}</span>
      </span>
    </>
  );
  return (
    <div className="flex min-h-15 items-center gap-2">
      {href ? (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 rounded-surface p-2 transition-colors hover:bg-hover">{body}</Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3 p-2">{body}</div>
      )}
      {trailing}
    </div>
  );
}
