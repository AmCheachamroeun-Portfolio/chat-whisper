'use client';

import { Bell, X } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState, PageHeader, RowSkeletons } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { cn } from '@/utils/cn';
import { formatDayLabel, formatTime } from '@/utils/format';
import { markNotificationsRead, removeNotification, useNotifications } from './hooks';
import { notificationText } from './text';

export function NotificationsScreen() {
  const uid = useUid();
  const { items, loaded, failed } = useNotifications();
  const profiles = useProfiles(items.map((n) => n.actorId));
  const unread = items.filter((n) => !n.read).map((n) => n.id);

  return (
    <div className="panel flex min-w-0 flex-1 flex-col">
      <PageHeader title="Notifications">
        {unread.length > 0 && <Button variant="ghost" size="sm" onClick={() => markNotificationsRead(uid, unread)}>Mark all read</Button>}
      </PageHeader>
      <div className="scroll-area flex-1">
        <div className="mx-auto max-w-xl px-3 py-3">
          {!loaded ? <RowSkeletons count={4} /> : failed ? (
            <EmptyState icon={Bell} title="Notifications aren’t loading">We couldn’t read your notifications, so an empty list here would not be true. Check your connection and reload. If it keeps happening, the site’s Firebase rules may be out of date.</EmptyState>
          ) : items.length === 0 ? (
            <EmptyState icon={Bell} title="Nothing new">Group invitations, role changes and accepted contact requests appear here. New messages show in your chats.</EmptyState>
          ) : (
            <ul className="rounded-[18px] border border-line bg-surface/85 p-1">
              {items.map((n) => {
                const actor = displayNameOf(profiles[n.actorId]);
                const body = (
                  <>
                    <Avatar name={actor} seed={n.actorId} src={profiles[n.actorId]?.avatarUrl} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block [overflow-wrap:anywhere]', !n.read && 'font-semibold')}>{notificationText(n, actor)}</span>
                      <span className="block text-[12.5px] text-faint">{formatDayLabel(n.createdAt)}, {formatTime(n.createdAt)}</span>
                    </span>
                    {!n.read && <span className="size-2 shrink-0 rounded-full bg-accent"><span className="sr-only">Unread</span></span>}
                  </>
                );
                const shared = 'flex min-w-0 flex-1 items-center gap-3 rounded-surface p-2.5';
                return (
                  <li key={n.id} className="flex items-center gap-1">
                    {n.type === 'group_removed' ? (
                      <button type="button" onClick={() => markNotificationsRead(uid, n.read ? [] : [n.id])} className={cn(shared, 'text-left hover:bg-hover')}>{body}</button>
                    ) : (
                      <Link href={`/chats/${n.conversationId}`} onClick={() => markNotificationsRead(uid, n.read ? [] : [n.id])} className={cn(shared, 'hover:bg-hover')}>{body}</Link>
                    )}
                    <IconButton label="Dismiss notification" onClick={() => void removeNotification(uid, n.id)}><X className="size-4" /></IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
