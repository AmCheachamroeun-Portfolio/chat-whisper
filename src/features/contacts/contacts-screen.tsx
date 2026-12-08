'use client';

import { Clock, MessageSquare, Send, UserMinus, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState, PageHeader, RowSkeletons } from '@/components/ui/states';
import { useEntries } from '@/features/conversations/workspace';
import { useProfiles } from '@/features/profile/profiles';
import { RequestLists } from '@/features/requests/request-lists';
import { canRequest, relationLabel, relationOf } from '@/features/requests/relation';
import { openRequestDialog, useRequests } from '@/features/requests/store';
import type { PublicProfile } from '@/types/models';
import { useContactBook, usePersonActions } from './hooks';
import { PersonRow } from './person-row';
import { emptySearchMessage, usePeopleSearch } from './use-people-search';

export function ContactsScreen() {
  const [term, setTerm] = useState('');
  const { ids: contacts, connected } = useContactBook();
  const entries = useEntries();
  const recentIds = entries.filter((e) => e.peerId && e.conversation.messageCount > 0).slice(0, 5).map((e) => e.peerId!);
  const profiles = useProfiles([...(contacts ?? []), ...recentIds]);
  const search = usePeopleSearch(term);
  const actions = usePersonActions();
  const waiting = useRequests((s) => s.incoming.length + s.outgoing.length > 0);
  const incomingIds = useRequests((s) => s.incoming.map((r) => r.from));
  const outgoingIds = useRequests((s) => s.outgoing.map((r) => r.to));
  const needle = term.trim().toLowerCase().replace(/^@/, '');
  const mine = (contacts ?? []).flatMap((id) => profiles[id] ?? [])
    .filter((p) => !needle || p.displayName.toLowerCase().includes(needle) || p.username.includes(needle))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
  const others = search.people.filter((p) => !contacts?.includes(p.uid));
  const recent = recentIds.flatMap((id) => profiles[id] ?? []);
  const empty = emptySearchMessage(needle, search.failed);
  const searchFailed = search.active && !search.searching && search.failed;

  const row = (p: PublicProfile) => {
    const saved = contacts?.includes(p.uid);
    const relation = relationOf({
      self: false, blocked: false, incoming: incomingIds.includes(p.uid), outgoing: outgoingIds.includes(p.uid),
      saved: !!saved, connected: connected.includes(p.uid),
    });
    const label = relationLabel(relation);
    return (
      <li key={p.uid}>
        <PersonRow profile={p} query={term} href={`/contacts/${p.uid}`}
          subtitle={label ? <><span className="font-medium text-accent-text">{label}</span> · @{p.username}</> : undefined}
          trailing={
            <span className="flex">
              <IconButton label={`Message ${p.displayName}`} disabled={actions.opening === p.uid} onClick={() => void actions.message(p.uid)}><MessageSquare className="size-[18px]" /></IconButton>
              {relation === 'outgoing' && (
                <IconButton label={`Request to ${p.displayName} is pending. Open to cancel it`} onClick={() => openRequestDialog(p.uid)}><Clock className="size-[18px]" /></IconButton>
              )}
              {canRequest(relation) && (
                <IconButton label={`Send a contact request to ${p.displayName}`} onClick={() => openRequestDialog(p.uid)}><Send className="size-[18px]" /></IconButton>
              )}
              <IconButton label={saved ? `Remove ${p.displayName} from your contacts` : `Add ${p.displayName} to your contacts. They aren’t notified`} onClick={() => void (saved ? actions.removeContact(p.uid) : actions.addContact(p.uid))}>
                {saved ? <UserMinus className="size-[18px]" /> : <UserPlus className="size-[18px]" />}
              </IconButton>
            </span>
          } />
      </li>
    );
  };

  const section = (title: string, list: PublicProfile[]) => list.length > 0 && (
    <section className="mt-6">
      <h2 className="mb-2 px-3 text-[13px] font-semibold text-muted">{title}</h2>
      <ul className="rounded-[18px] border border-line bg-surface/85 px-1">{list.map(row)}</ul>
    </section>
  );

  return (
    <div className="panel flex min-w-0 flex-1 flex-col">
      <PageHeader title="Contacts" />
      <div className="scroll-area flex-1">
        <div className="mx-auto max-w-xl px-3 py-4">
          <input type="search" data-shortcut="search" className="field !rounded-full" autoCapitalize="none" placeholder="Search names or usernames" aria-label="Search contacts and people" value={term} onChange={(e) => setTerm(e.target.value)} />
          {!needle && <RequestLists />}
          {contacts === null ? <RowSkeletons count={4} /> : (
            <>
              {!needle && section('Recent', recent)}
              {section('Contacts', mine)}
              {search.searching && <div className="flex justify-center py-6"><Spinner label="Searching" /></div>}
              {search.active && section('People', others)}
              {!needle && !waiting && mine.length === 0 && recent.length === 0 && (
                <EmptyState icon={Users} title="Find your people">Search by username to add contacts or start a conversation.</EmptyState>
              )}
              {searchFailed && mine.length > 0 && (
                <p role="alert" className="mt-4 px-3 text-[13.5px] text-danger">People search isn’t working right now. Check your connection and try again.</p>
              )}
              {needle && !search.searching && mine.length === 0 && others.length === 0 && (
                <EmptyState title={empty.title}>{empty.body}</EmptyState>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
