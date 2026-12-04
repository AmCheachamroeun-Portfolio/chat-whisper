'use client';

import {
  Ban, Crown, LogOut, MoreHorizontal, Shield, ShieldOff, UserMinus, UserPlus, X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TextArea, TextField } from '@/components/ui/field';
import { ContextMenu, type Anchor, type MenuItem } from '@/components/ui/menu';
import { useUid } from '@/features/auth/session';
import { matchesSearch } from '@/features/chat/model';
import { useBlocked, useContacts, usePersonActions } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { MemberPicker } from '@/features/groups/member-picker';
import { InviteLinks } from '@/features/groups/invite-links';
import { PermissionsEditor } from '@/features/groups/permissions-editor';
import { canAddMembers, canChangePermissions, canEditGroup, canManageInvites, canRemoveMember, canSetRole, canTransferOwnership } from '@/features/groups/permissions';
import { AvatarUpload } from '@/features/media/avatar-upload';
import { useBio } from '@/features/profile/bio';
import { loadProfile } from '@/features/profile/profiles';
import { usePresence } from '@/features/presence/presence';
import { LIMITS } from '@/lib/constants';
import type { GroupAction } from '@/lib/validation/schemas';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import type { Member, PublicProfile } from '@/types/models';
import { ConversationPreferences } from './conversation-preferences';
import { Row, Section } from './panel-parts';
import { SharedMedia } from './shared-media';
import type { Entry } from './workspace';

type Confirm = { title: string; body: string; label: string; run: () => Promise<unknown> };

export function DetailsPanel({ entry, members, profiles, onClose, onJump }: {
  entry: Entry;
  members: Member[];
  profiles: Record<string, PublicProfile | null>;
  onClose: () => void;
  /** Shows a message in the conversation. */
  onJump: (id: string) => void;
}) {
  const { conversation, peerId, title, state } = entry;
  const cid = conversation.id;
  const uid = useUid();
  const router = useRouter();
  const contacts = useContacts();
  const blocked = useBlocked();
  const people = usePersonActions();
  const profile = peerId ? profiles[peerId] : null;
  const bio = useBio(profile).text;
  const myRole = members.find((m) => m.uid === uid)?.role ?? 'member';
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);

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
          <Avatar name={title} src={entry.avatarUrl} seed={peerId ?? cid} size={92} saved={conversation.type === 'saved'} />
          <p className="mt-3 max-w-full text-[19px] font-semibold [overflow-wrap:anywhere]">{title}</p>
          {profile && <p className="text-[13.5px] text-faint">@{profile.username}</p>}
          {conversation.type === 'saved' && <p className="mt-1 max-w-64 text-[13.5px] text-faint">A private place for notes, links and files. Forward any message here to keep it. Only you can open it.</p>}
          {(bio || conversation.description) && (
            <p className="mt-2 max-w-full text-[14px] whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{bio || conversation.description}</p>
          )}
        </div>

        {conversation.type === 'group' && canEditGroup(myRole, conversation.permissions) && <GroupEditor entry={entry} onSave={group} />}

        <ConversationPreferences entry={entry} />

        {conversation.type === 'group' && canChangePermissions(myRole) && (
          <Section title="Permissions">
            <PermissionsEditor value={conversation.permissions} onChange={(permissions) => group({ action: 'permissions', permissions })} />
          </Section>
        )}

        {conversation.type === 'group' && canManageInvites(myRole) && <InviteLinks cid={cid} />}

        {conversation.type === 'group' && (
          <MemberSection members={members} profiles={profiles} myRole={myRole} canAdd={canAddMembers(myRole, conversation.permissions)} onAction={group} onConfirm={setConfirm} />
        )}

        <Section title="Shared"><SharedMedia cid={cid} state={state} onShow={onJump} /></Section>

        {conversation.type !== 'saved' && <Section title={conversation.type === 'group' ? 'Membership' : 'Privacy'}>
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
        </Section>}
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

function MemberSection({ members, profiles, myRole, canAdd, onAction, onConfirm }: {
  members: Member[];
  profiles: Record<string, PublicProfile | null>;
  myRole: Member['role'];
  canAdd: boolean;
  onAction: (a: GroupAction) => Promise<unknown>;
  onConfirm: (c: Confirm) => void;
}) {
  const uid = useUid();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<{ anchor: Anchor; items: MenuItem[] } | null>(null);
  const [find, setFind] = useState('');
  const order = { owner: 0, admin: 1, member: 2 };
  const listed = [...members]
    .filter((m) => !find.trim() || matchesSearch(`${profiles[m.uid]?.displayName ?? ''} ${profiles[m.uid]?.username ?? ''}`, find))
    .sort((a, b) => order[a.role] - order[b.role] || a.joinedAt - b.joinedAt);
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
    <Section title={`Members · ${members.length}`} action={canAdd && (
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
      {members.length > 6 && (
        <input type="search" className="field my-1.5 !min-h-9 !py-1.5" placeholder="Search members" aria-label="Search members" value={find}
          onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && find) { e.stopPropagation(); setFind(''); } }} />
      )}
      {listed.length === 0 && find.trim() && <p className="py-3 text-center text-[13.5px] text-faint">No member matches “{find.trim()}”.</p>}
      <ul aria-label="Group members">
        {listed.map((m) => {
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
