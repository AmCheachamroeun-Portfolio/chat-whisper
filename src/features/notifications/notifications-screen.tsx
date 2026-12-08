'use client';

import { Bell, X } from 'lucide-react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { EmptyState, PageHeader, RowSkeletons } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { requestStatus } from '@/features/requests/relation';
import { AnswerButtons } from '@/features/requests/request-lists';
import { useRequests } from '@/features/requests/store';
import { cn } from '@/utils/cn';
import { formatDayLabel, formatTime } from '@/utils/format';
import { markNotificationsRead, removeNotification, useNotifications } from './hooks';
import { notificationText } from './text';

/** How a request that is no longer waiting is described to the person who received it. */
const REQUEST_STATUS_TEXT = {
  accepted: (name: string) => `You accepted. You and ${name} are connected.`,
  declined: () => 'You declined this request.',
  cancelled: (name: string) => `${name} cancelled this request.`,
  closed: () => 'This request is no longer pending.',
} as const;

export function NotificationsScreen() {
  const uid = useUid();
  const { items, loaded, failed } = useNotifications();
  const incoming = useRequests((s) => s.incoming);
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
                const isRequest = n.type === 'request_received';
                const status = isRequest ? requestStatus(n, incoming, n.actorId) : null;
                return (
                  <li key={n.id} className="flex flex-wrap items-center gap-x-1">
                    {n.type === 'group_removed' ? (
                      <button type="button" onClick={() => markNotificationsRead(uid, n.read ? [] : [n.id])} className={cn(shared, 'text-left hover:bg-hover')}>{body}</button>
                    ) : (
                      <Link href={isRequest ? `/contacts/${n.actorId}` : `/chats/${n.conversationId}`} onClick={() => markNotificationsRead(uid, n.read ? [] : [n.id])} className={cn(shared, 'hover:bg-hover')}>{body}</Link>
                    )}
                    <IconButton label="Dismiss notification" onClick={() => void removeNotification(uid, n.id)}><X className="size-4" /></IconButton>
                    {status && (
                      <div className="basis-full pr-2 pb-2.5 pl-[3.75rem]" data-request-status={status}>
                        {status === 'waiting'
                          ? <AnswerButtons from={n.actorId} name={actor} />
                          : <p className="text-[13px] font-medium text-muted">{REQUEST_STATUS_TEXT[status](actor)}</p>}
                      </div>
                    )}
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
