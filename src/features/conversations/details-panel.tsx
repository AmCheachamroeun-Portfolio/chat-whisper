'use client';

import { getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  Archive, ArchiveRestore, Ban, BellOff, Bell, Crown, LogOut, MailOpen, MoreHorizontal, Pin, PinOff,
  Shield, ShieldOff, UserMinus, UserPlus, X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TextArea, TextField } from '@/components/ui/field';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { useUid } from '@/features/auth/session';
import { setConversationState, messagesCol, toMessage } from '@/features/chat/repository';
import { useBlocked, useContacts, usePersonActions } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { MemberPicker } from '@/features/groups/member-picker';
import { canAddMembers, canEditGroup, canRemoveMember, canSetRole, canTransferOwnership } from '@/features/groups/permissions';
import { AvatarUpload } from '@/features/media/avatar-upload';
import { FileAttachment, ImageAttachment, ImageViewer } from '@/features/media/message-media';
import { loadProfile } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { LIMITS } from '@/lib/constants';
import type { GroupAction } from '@/lib/validation/schemas';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { Attachment, Member, PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';
import type { Entry } from './workspace';

const Section = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="px-3 pb-4">
    <div className="mb-1 flex min-h-8 items-center justify-between px-2">
      <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
      {action}
    </div>
    {children && <div className="rounded-[17px] bg-surface/80 px-3 py-1.5">{children}</div>}
  </section>
);

const Row = ({ icon: Icon, label, onClick, danger }: { icon: typeof Pin; label: string; onClick: () => void; danger?: boolean }) => (
  <button type="button" onClick={onClick} className={cn('-mx-2 flex h-11 w-[calc(100%+16px)] items-center gap-3 rounded-control px-2 text-left text-[14.5px] hover:bg-hover', danger && 'text-danger')}>
    <Icon className={cn('size-[18px]', !danger && 'text-accent-text')} strokeWidth={1.7} aria-hidden="true" />{label}
  </button>
);

type Confirm = { title: string; body: string; label: string; run: () => Promise<unknown> };

export function DetailsPanel({ entry, members, profiles, onClose }: {
  entry: Entry;
  members: Member[];
  profiles: Record<string, PublicProfile | null>;
  onClose: () => void;
}) {
  const { conversation, peerId, title, state } = entry;
  const cid = conversation.id;
  const uid = useUid();
  const router = useRouter();
  const contacts = useContacts();
  const blocked = useBlocked();
  const people = usePersonActions();
  const profile = peerId ? profiles[peerId] : null;
  const myRole = members.find((m) => m.uid === uid)?.role ?? 'member';
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);

  const preference = (patch: Parameters<typeof setConversationState>[2]) =>
    setConversationState(uid, cid, patch).catch(() => toastError(null, "Couldn't update this conversation."));

  const group = (action: GroupAction) => api(`/api/groups/${cid}`, { body: action });

  useEffect(() => { if (peerId) void loadProfile(peerId, true); }, [peerId]);

  return (
    <aside aria-label="Conversation details" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      className="panel animate-screen fixed inset-0 z-30 flex flex-col max-md:bg-canvas md:inset-y-2.5 md:right-2.5 md:left-auto md:w-[22.5rem] lg:static lg:z-auto lg:w-80 lg:shrink-0">
      <div className="pt-safe shrink-0">
        <div className="flex h-15 items-center justify-between pr-2.5 pl-5">
          <h2 className="font-semibold">Details</h2>
          <IconButton label="Close details" autoFocus onClick={onClose}><X className="size-5" /></IconButton>
        </div>
      </div>
      <div className="scroll-area pb-safe flex-1">
        <div className="flex flex-col items-center px-5 pt-3 pb-6 text-center">
          <Avatar name={title} src={entry.avatarUrl} seed={peerId ?? cid} size={92} />
          <p className="mt-3 max-w-full text-[19px] font-semibold [overflow-wrap:anywhere]">{title}</p>
          {profile && <p className="text-[13.5px] text-faint">@{profile.username}</p>}
          {(profile?.bio || conversation.description) && (
            <p className="mt-2 max-w-full text-[14px] whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{profile?.bio || conversation.description}</p>
          )}
        </div>

        {conversation.type === 'group' && canEditGroup(myRole) && <GroupEditor entry={entry} onSave={group} />}

        <Section title="This conversation">
          <Row icon={state.pinned ? PinOff : Pin} label={state.pinned ? 'Unpin' : 'Pin to top'} onClick={() => void preference({ pinned: !state.pinned })} />
          <Row icon={state.muted ? Bell : BellOff} label={state.muted ? 'Unmute notifications' : 'Mute notifications'} onClick={() => void preference({ muted: !state.muted })} />
          <Row icon={MailOpen} label="Mark as unread" onClick={() => { void preference({ markedUnread: true }); router.push('/chats'); }} />
          <Row icon={state.archived ? ArchiveRestore : Archive} label={state.archived ? 'Restore from archive' : 'Archive'}
            onClick={() => { void preference({ archived: !state.archived }); toast(state.archived ? 'Restored' : 'Archived'); }} />
        </Section>

        {conversation.type === 'group' && (
          <MemberSection cid={cid} members={members} profiles={profiles} myRole={myRole} onAction={group} onConfirm={setConfirm} />
        )}

        <SharedMedia cid={cid} />

        <Section title={conversation.type === 'group' ? 'Membership' : 'Privacy'}>
          {conversation.type === 'group' ? (
            <>
              <Row icon={LogOut} danger label="Leave group" onClick={() => setConfirm({
                title: 'Leave group?', label: 'Leave',
                body: myRole === 'owner' && members.length > 1
                  ? 'You own this group. Transfer ownership to another member first.'
                  : members.length <= 1 ? 'You are the last member. The group and its history will be permanently deleted.'
                  : 'You will no longer see this conversation.',
                run: async () => { await group({ action: 'leave' }); router.replace('/chats'); },
              })} />
            </>
          ) : peerId && profile !== null ? (
            <>
              {contacts?.includes(peerId)
                ? <Row icon={UserMinus} label="Remove from contacts" onClick={() => void people.removeContact(peerId)} />
                : !blocked?.includes(peerId) && <Row icon={UserPlus} label="Add to contacts" onClick={() => void people.addContact(peerId)} />}
              {blocked?.includes(peerId)
                ? <Row icon={Ban} label="Unblock" onClick={() => void people.setBlocked(peerId, false)} />
                : <Row icon={Ban} danger label="Block" onClick={() => setConfirm({
                    title: `Block ${title}?`, label: 'Block',
                    body: 'Neither of you will be able to send messages here, and you won’t see each other’s online status.',
                    run: () => people.setBlocked(peerId, true),
                  })} />}
            </>
          ) : <p className="text-[13.5px] text-faint">This account no longer exists.</p>}
        </Section>
      </div>

      <ConfirmDialog open={!!confirm} title={confirm?.title ?? ''} body={confirm?.body} confirmLabel={confirm?.label ?? ''} loading={busy}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setBusy(true);
          try { await confirm!.run(); setConfirm(null); } catch (e) { toastError(e); }
          finally { setBusy(false); }
        }} />
    </aside>
  );
}

function GroupEditor({ entry, onSave }: { entry: Entry; onSave: (a: GroupAction) => Promise<unknown> }) {
  const { conversation } = entry;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Group settings" action={
      <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => { setName(conversation.name); setDescription(conversation.description); setOpen(!open); }}>{open ? 'Close' : 'Edit'}</Button>
    }>
      {open && (
        <form className="space-y-3 pt-2" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try { await onSave({ action: 'update', name, description }); setOpen(false); }
          catch (error) { toastError(error); }
          finally { setBusy(false); }
        }}>
          <AvatarUpload name={conversation.name} seed={conversation.id} src={conversation.avatarUrl} purpose="groupAvatar" conversationId={conversation.id}
            onChange={(avatarMediaId) => onSave({ action: 'update', avatarMediaId })} />
          <TextField label="Name" required maxLength={LIMITS.groupName} value={name} onChange={(e) => setName(e.target.value)} />
          <TextArea label="Description" maxLength={LIMITS.groupDescription} value={description} onChange={(e) => setDescription(e.target.value)} />
          <Button type="submit" size="sm" loading={busy} disabled={!name.trim()}>Save</Button>
        </form>
      )}
    </Section>
  );
}

function MemberRow({ member, profile, self, trailing }: { member: Member; profile: PublicProfile; self: boolean; trailing: ReactNode }) {
  const presence = usePresence(self ? null : member.uid);
  const role = member.role === 'member' ? null : member.role === 'owner' ? 'Owner' : 'Admin';
  return (
    <PersonRow profile={profile} trailing={trailing} href={self ? '/settings/profile' : `/contacts/${member.uid}`}
      subtitle={[self ? 'You' : null, role, presence?.online ? 'Online' : null].filter(Boolean).join(', ') || `@${profile.username}`} />
  );
}

function MemberSection({ cid, members, profiles, myRole, onAction, onConfirm }: {
  cid: string;
  members: Member[];
  profiles: Record<string, PublicProfile | null>;
  myRole: Member['role'];
  onAction: (a: GroupAction) => Promise<unknown>;
  onConfirm: (c: Confirm) => void;
}) {
  const uid = useUid();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ anchor: Anchor; items: MenuItem[] } | null>(null);
  const order = { owner: 0, admin: 1, member: 2 };
  const run = (a: GroupAction) => onAction(a).catch((e) => toastError(e));

  const itemsFor = (m: Member, name: string): MenuItem[] => [
    ...(canSetRole(myRole, m.role) ? [m.role === 'admin'
      ? { label: 'Remove as admin', icon: ShieldOff, onSelect: () => void run({ action: 'setRole', memberId: m.uid, role: 'member' }) }
      : { label: 'Make admin', icon: Shield, onSelect: () => void run({ action: 'setRole', memberId: m.uid, role: 'admin' }) }] : []),
    ...(canTransferOwnership(myRole, m.role) ? [{ label: 'Transfer ownership', icon: Crown, onSelect: () => onConfirm({
      title: 'Transfer ownership?', body: `${name} will own the group and you’ll become an admin.`, label: 'Transfer',
      run: () => onAction({ action: 'transfer', memberId: m.uid }),
    }) }] : []),
    ...(canRemoveMember(myRole, m.role) ? [{ label: 'Remove from group', icon: UserMinus, danger: true, onSelect: () => onConfirm({
      title: `Remove ${name}?`, body: 'They will lose access to this conversation and its files.', label: 'Remove',
      run: () => onAction({ action: 'removeMember', memberId: m.uid }),
    }) }] : []),
  ];

  return (
    <Section title={`Members · ${members.length}`} action={canAddMembers(myRole) && (
      <Button variant="ghost" size="sm" aria-expanded={adding} onClick={() => { setAdding(!adding); setSelected([]); }}>{adding ? 'Cancel' : 'Add'}</Button>
    )}>
      {adding && (
        <div className="mb-3 border-b border-line pt-1.5 pb-4">
          <MemberPicker selected={selected} onChange={setSelected} exclude={members.map((m) => m.uid)} max={LIMITS.groupMembers - members.length} />
          <Button size="sm" className="mt-2 w-full" disabled={!selected.length} loading={busy} onClick={async () => {
            setBusy(true);
            try { await onAction({ action: 'addMembers', memberIds: selected }); setAdding(false); setSelected([]); }
            catch (e) { toastError(e); }
            finally { setBusy(false); }
          }}>Add to group</Button>
        </div>
      )}
      <ul aria-label={`Members of group ${cid}`}>
        {[...members].sort((a, b) => order[a.role] - order[b.role] || a.joinedAt - b.joinedAt).map((m) => {
          const profile = profiles[m.uid];
          if (!profile) return null;
          const items = m.uid === uid ? [] : itemsFor(m, profile.displayName);
          return (
            <li key={m.uid}>
              <MemberRow member={m} profile={profile} self={m.uid === uid} trailing={items.length > 0 && (
                <IconButton label={`Manage ${profile.displayName}`} aria-haspopup="menu" onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ anchor: { x: r.right - 210, y: r.bottom }, items });
                }}><MoreHorizontal className="size-4" /></IconButton>
              )} />
            </li>
          );
        })}
      </ul>
      {menu && <ContextMenu anchor={menu.anchor} items={menu.items} label="Manage member" onClose={() => setMenu(null)} />}
    </Section>
  );
}

const SHARED_PAGE = 24;

/** Queried only when opened, so details cost nothing until someone looks. */
function SharedMedia({ cid }: { cid: string }) {
  const [tab, setTab] = useState<'image' | 'file' | null>(null);
  const [data, setData] = useState<Partial<Record<'image' | 'file', Attachment[]>>>({});
  const [failed, setFailed] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const items = tab ? data[tab] : undefined;

  useEffect(() => {
    if (!tab || data[tab]) return;
    getDocs(query(messagesCol(cid), where('type', '==', tab), orderBy('createdAt', 'desc'), limit(SHARED_PAGE))).then(
      (s) => setData((d) => ({ ...d, [tab]: s.docs.map(toMessage).flatMap((m) => m.attachment ?? []) })),
      () => setFailed(true),
    );
  }, [tab, cid, data]);

  return (
    <Section title="Shared">
      <div className="my-1.5 flex gap-1 rounded-full bg-raised p-1" role="group" aria-label="Shared items">
        {([['image', 'Photos'], ['file', 'Files']] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => { setFailed(false); setTab(tab === key ? null : key); }}
            className={cn('h-8 flex-1 rounded-full text-[13.5px] font-medium', tab === key ? 'bg-surface text-ink shadow-bubble' : 'text-muted')}>{label}</button>
        ))}
      </div>
      {tab && (
        <div className="mt-2.5 mb-1.5">
          {failed ? <p role="alert" className="text-[13.5px] text-danger">Couldn’t load shared items.</p>
            : !items ? <div className="flex justify-center py-4"><Spinner label="Loading" /></div>
            : items.length === 0 ? <p className="py-3 text-center text-[13.5px] text-faint">No {tab === 'image' ? 'photos' : 'files'} shared yet.</p>
            : tab === 'image' ? (
              <div className="grid grid-cols-3 gap-1">
                {items.map((a) => <ImageAttachment key={a.mediaId} attachment={a} onOpen={() => setViewer(a.mediaId)} className="relative block aspect-square overflow-hidden rounded-[10px] bg-raised" />)}
              </div>
            ) : <div className="space-y-1.5">{items.map((a) => <FileAttachment key={a.mediaId} attachment={a} />)}</div>}
        </div>
      )}
      {viewer && <ImageViewer items={data.image ?? []} startId={viewer} onClose={() => setViewer(null)} />}
    </Section>
  );
}
