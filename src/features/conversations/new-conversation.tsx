'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { TextArea, TextField } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { PageHeader } from '@/components/ui/states';
import { useContacts, usePersonActions } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { usePeopleSearch } from '@/features/contacts/use-people-search';
import { MemberPicker } from '@/features/groups/member-picker';
import { useProfiles } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import { cn } from '@/utils/cn';

export function NewConversation() {
  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  return (
    <div className="panel flex min-w-0 flex-1 flex-col">
      <PageHeader title="New conversation" leading={<Link href="/chats" aria-label="Back to chats" className="-ml-2 flex size-10 items-center justify-center rounded-full text-accent-text hover:bg-hover md:hidden"><ChevronLeft className="size-6" /></Link>} />
      <div className="scroll-area pb-safe flex-1">
        <div className="mx-auto max-w-md px-4 py-5">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-hover p-[3px]" role="group" aria-label="Conversation type">
            {([['direct', 'Direct message'], ['group', 'New group']] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)} className={cn('h-9 rounded-full text-[14px] font-medium transition-colors', mode === key ? 'bg-surface shadow-bubble' : 'text-muted')}>{label}</button>
            ))}
          </div>
          {mode === 'direct' ? <DirectPicker /> : <GroupForm />}
        </div>
      </div>
    </div>
  );
}

function DirectPicker() {
  const [term, setTerm] = useState('');
  const search = usePeopleSearch(term);
  const contacts = useContacts();
  const profiles = useProfiles(contacts ?? []);
  const people = usePersonActions();
  const list = search.active ? search.people : (contacts ?? []).flatMap((id) => profiles[id] ?? []);
  return (
    <>
      <input autoFocus type="search" className="field" autoCapitalize="none" placeholder="Search by username" aria-label="Search people by username" value={term} onChange={(e) => setTerm(e.target.value)} />
      <h2 className="mt-5 mb-1 text-[13px] font-semibold text-muted">{search.active ? 'Results' : 'Your contacts'}</h2>
      {search.searching ? <div className="flex justify-center py-6"><Spinner label="Searching" /></div> : list.length === 0 ? (
        <p className="py-4 text-[14px] text-faint">{search.failed ? 'Search failed. Check your connection.' : search.active ? 'No one found. Usernames are matched from the beginning.' : 'No contacts yet. Search for a username above.'}</p>
      ) : (
        <ul>
          {list.map((p) => (
            <li key={p.uid}>
              <PersonRow profile={p} query={term} trailing={<Button size="sm" variant="secondary" loading={people.opening === p.uid} onClick={() => void people.message(p.uid)}>Message</Button>} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function GroupForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        const { conversationId } = await api<{ conversationId: string }>('/api/groups', { body: { name, description, memberIds } });
        router.push(`/chats/${conversationId}`);
      } catch (error) { toastError(error); setBusy(false); }
    }}>
      <TextField label="Group name" required maxLength={LIMITS.groupName} value={name} onChange={(e) => setName(e.target.value)} />
      <TextArea label="Description (optional)" maxLength={LIMITS.groupDescription} value={description} onChange={(e) => setDescription(e.target.value)} />
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-muted">Members</legend>
        <MemberPicker selected={memberIds} onChange={setMemberIds} max={LIMITS.groupMembers - 1} />
      </fieldset>
      <Button type="submit" className="w-full" loading={busy} disabled={!name.trim() || memberIds.length === 0}>Create group</Button>
    </form>
  );
}
