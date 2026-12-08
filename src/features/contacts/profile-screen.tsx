'use client';

import { Ban, ChevronLeft, Clock, Flag, MessageSquare, Send, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, PageHeader } from '@/components/ui/states';
import { useUid } from '@/features/auth/session';
import { useBio } from '@/features/profile/bio';
import { loadProfile, useProfile } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { openReport } from '@/features/reports/store';
import { ProfileShare } from '@/features/sharing/profile-share';
import { AnswerButtons } from '@/features/requests/request-lists';
import { canRequest, relationLabel, relationOf, REQUEST_CAPTION, SAVE_CAPTION } from '@/features/requests/relation';
import { cancelContactRequest, openRequestDialog, useRequests } from '@/features/requests/store';
import { cn } from '@/utils/cn';
import { formatLastSeen } from '@/utils/format';
import { useBlocked, useContactBook, usePersonActions } from './hooks';

export function ProfileScreen({ userId }: { userId: string }) {
  const uid = useUid();
  const profile = useProfile(userId);
  const bio = useBio(profile).text;
  const book = useContactBook();
  const blocked = useBlocked();
  const actions = usePersonActions();
  const presence = usePresence(userId === uid ? null : userId);
  const [confirm, setConfirm] = useState(false);
  const isBlocked = !!blocked?.includes(userId);
  const saved = !!book.ids?.includes(userId);
  const incoming = useRequests((s) => s.incoming.find((r) => r.from === userId));
  const requested = useRequests((s) => s.outgoing.some((r) => r.to === userId));
  const [cancelling, setCancelling] = useState(false);
  const relation = relationOf({
    self: userId === uid, blocked: isBlocked, incoming: !!incoming, outgoing: requested, saved, connected: book.connected.includes(userId),
  });
  const status = relationLabel(relation);
  useEffect(() => { void loadProfile(userId, true); }, [userId]);

  return (
    <div className="panel flex min-w-0 flex-1 flex-col">
      <PageHeader title="Profile" leading={<Link href="/contacts" aria-label="Back to contacts" className="-ml-2 flex size-10 items-center justify-center rounded-full text-accent-text hover:bg-hover"><ChevronLeft className="size-6" /></Link>} />
      <div className="scroll-area flex-1">
        {profile === undefined ? <div className="flex justify-center py-16"><Spinner size={22} label="Loading profile" /></div>
          : profile === null ? <EmptyState title="Account not found">This person may have deleted their account.</EmptyState>
          : (
            <div className="mx-auto flex max-w-sm flex-col items-center px-5 py-10 text-center">
              <Avatar name={profile.displayName} seed={userId} src={profile.avatarUrl} size={104} online={presence?.online} />
              <h2 className="mt-4 max-w-full text-2xl font-semibold [overflow-wrap:anywhere]">{profile.displayName}</h2>
              <p className="text-faint">@{profile.username}</p>
              <p className="mt-1 min-h-5 text-[13px] text-faint">{presence?.online ? 'Online' : presence?.lastSeen ? formatLastSeen(presence.lastSeen) : ''}</p>
              {status && (
                <p data-relation={relation} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-[13px] font-medium text-accent-text">
                  {relation === 'connected' ? <UserCheck className="size-3.5" aria-hidden="true" /> : relation === 'outgoing' ? <Clock className="size-3.5" aria-hidden="true" /> : relation === 'saved' ? <UserPlus className="size-3.5" aria-hidden="true" /> : null}
                  {status}
                </p>
              )}
              {bio && <p className="mt-3 whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{bio}</p>}
              {userId === uid && <ProfileShare profile={profile} className="mt-8 w-full" />}
              {userId !== uid && incoming && !isBlocked && (
                <div className="mt-8 w-full rounded-[22px] border border-line bg-surface/85 p-4">
                  <p className="font-medium">Sent you a contact request</p>
                  {incoming.note && <p className="mt-2 whitespace-pre-wrap text-[14px] text-muted [overflow-wrap:anywhere]">{incoming.note}</p>}
                  <div className="mt-3 flex justify-center"><AnswerButtons from={userId} name={profile.displayName} /></div>
                </div>
              )}
              {userId !== uid && (
                <div className={cn('w-full space-y-2 rounded-[22px] border border-line bg-surface/85 p-3', incoming && !isBlocked ? 'mt-3' : 'mt-8')}>
                  <Button className="w-full" disabled={isBlocked} loading={actions.opening === userId} onClick={() => void actions.message(userId)}><MessageSquare className="size-4" />Message</Button>
                  {!isBlocked && (
                    <div className="space-y-0.5 pt-1">
                      <Button variant="secondary" className="w-full" onClick={() => void (saved ? actions.removeContact(userId) : actions.addContact(userId))}>
                        {saved ? <><UserMinus className="size-4" />Remove from contacts</> : <><UserPlus className="size-4" />Add to contacts</>}
                      </Button>
                      <p className="px-3 pb-1.5 text-[12.5px] leading-snug text-faint">{relation === 'connected' ? `You’re connected. Removing ${profile.displayName} only changes your own list.` : SAVE_CAPTION(profile.displayName)}</p>
                    </div>
                  )}
                  {!isBlocked && !incoming && (canRequest(relation) || relation === 'outgoing') && (
                    <div className="space-y-0.5">
                      {requested ? (
                        <Button variant="secondary" className="w-full" loading={cancelling} onClick={() => { setCancelling(true); void cancelContactRequest(userId).finally(() => setCancelling(false)); }}>
                          <Clock className="size-4" />Cancel contact request
                        </Button>
                      ) : (
                        <Button variant="secondary" className="w-full" onClick={() => openRequestDialog(userId)}>
                          <Send className="size-4" />Send contact request
                        </Button>
                      )}
                      <p className="px-3 pb-1.5 text-[12.5px] leading-snug text-faint">{requested ? `Waiting for ${profile.displayName} to respond. They’ve been notified.` : REQUEST_CAPTION(profile.displayName)}</p>
                    </div>
                  )}
                  <Button variant="ghost" className="w-full !text-danger" onClick={() => (isBlocked ? void actions.setBlocked(userId, false) : setConfirm(true))}><Ban className="size-4" />{isBlocked ? 'Unblock' : 'Block'}</Button>
                  <Button variant="ghost" className="w-full" onClick={() => openReport({ targetType: 'user', userId })}><Flag className="size-4" />Report</Button>
                </div>
              )}
              <ConfirmDialog open={confirm} title={`Block ${profile.displayName}?`} confirmLabel="Block" onClose={() => setConfirm(false)}
                onConfirm={() => { setConfirm(false); void actions.setBlocked(userId, true); }}
                body="They won’t be able to message you directly, send you requests, add you to groups, or see your online status. In groups you already share, you’ll still see each other’s messages." />
            </div>
          )}
      </div>
    </div>
  );
}
