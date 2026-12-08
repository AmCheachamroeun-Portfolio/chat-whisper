'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PersonRow } from '@/features/contacts/person-row';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { toast } from '@/stores/toast';
import type { ContactRequest, PublicProfile } from '@/types/models';
import { cancelContactRequest, requestAction, useRequests } from './store';

/** Accept or decline one person's request. Shared by the contacts list and their profile. */
export function AnswerButtons({ from, name }: { from: string; name: string }) {
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const answer = async (action: 'accept' | 'decline') => {
    setBusy(action);
    const done = await requestAction(action, from);
    setBusy(null);
    if (done) toast(action === 'accept' ? `You’re now connected with ${name}` : 'Request declined');
  };
  return (
    <span className="flex shrink-0 gap-1.5">
      <Button size="sm" variant="ghost" aria-label={`Decline ${name}`} disabled={!!busy} loading={busy === 'decline'} onClick={() => void answer('decline')}>Decline</Button>
      <Button size="sm" aria-label={`Accept ${name}`} disabled={!!busy} loading={busy === 'accept'} onClick={() => void answer('accept')}>Accept</Button>
    </span>
  );
}

function Note({ text }: { text: string }) {
  if (!text) return null;
  return <p className="mx-2 mb-2 rounded-surface bg-hover px-3 py-2 text-[14px] whitespace-pre-wrap text-muted [overflow-wrap:anywhere]">{text}</p>;
}

function Row({ request, otherId, profile, status, children }: {
  request: ContactRequest;
  otherId: string;
  profile: PublicProfile | null | undefined;
  status: string;
  children: React.ReactNode;
}) {
  return (
    <li className="py-0.5">
      <div className="flex flex-wrap items-center justify-end gap-x-2">
        <div className="min-w-48 flex-1">
          {profile ? <PersonRow profile={profile} href={`/contacts/${otherId}`} subtitle={<><span className="font-medium text-accent-text">{status}</span> · @{profile.username}</>} /> : <p className="flex min-h-15 items-center px-2 text-faint">{displayNameOf(profile)}</p>}
        </div>
        {/* A note takes a full line, so the buttons always follow what they answer. */}
        {request.note && <div className="basis-full"><Note text={request.note} /></div>}
        <div className="pr-1 pb-1">{children}</div>
      </div>
    </li>
  );
}

export function RequestLists() {
  const incoming = useRequests((s) => s.incoming);
  const outgoing = useRequests((s) => s.outgoing);
  const failed = useRequests((s) => s.failed);
  const profiles = useProfiles([...incoming.map((r) => r.from), ...outgoing.map((r) => r.to)]);
  const section = (title: string, rows: React.ReactNode[]) => rows.length > 0 && (
    <section className="mt-6" aria-label={title}>
      <h2 className="mb-2 px-3 text-[13px] font-semibold text-muted">{title}</h2>
      <ul className="divide-y divide-line rounded-[18px] border border-line bg-surface/85 px-1">{rows}</ul>
    </section>
  );
  return (
    <>
      {failed && (
        <p role="alert" className="mx-3 mt-4 rounded-surface bg-hover px-3 py-2 text-[14px] text-danger">
          Contact requests aren’t loading, so none are shown. Check your connection and reload. If it keeps happening, the site’s Firebase rules may be out of date.
        </p>
      )}
      {section('Requests', incoming.map((r) => (
        <Row key={r.from} request={r} otherId={r.from} profile={profiles[r.from]} status="Wants to connect">
          <AnswerButtons from={r.from} name={displayNameOf(profiles[r.from])} />
        </Row>
      )))}
      {section('Sent requests', outgoing.map((r) => (
        <Row key={r.to} request={r} otherId={r.to} profile={profiles[r.to]} status="Pending">
          <Button size="sm" variant="ghost" aria-label={`Cancel request to ${displayNameOf(profiles[r.to])}`} onClick={() => void cancelContactRequest(r.to)}>Cancel</Button>
        </Row>
      )))}
    </>
  );
}
