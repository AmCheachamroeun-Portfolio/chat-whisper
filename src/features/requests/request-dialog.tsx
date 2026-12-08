'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextArea } from '@/components/ui/field';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import { REQUEST_CAPTION } from './relation';
import { cancelContactRequest, sendContactRequest, useRequestDialog, useRequests } from './store';

/** Asks someone to connect. Opened from profiles and lists, and when someone only starts new chats with contacts. */
export function RequestDialog() {
  const userId = useRequestDialog((s) => s.userId);
  const required = useRequestDialog((s) => s.required);
  if (!userId) return null;
  return <Body key={userId} userId={userId} required={required} />;
}

function Body({ userId, required }: { userId: string; required: boolean }) {
  const profiles = useProfiles([userId]);
  const name = displayNameOf(profiles[userId]);
  const waiting = useRequests((s) => s.outgoing.some((r) => r.to === userId));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => useRequestDialog.setState({ userId: null, required: false });
  const run = async (task: () => Promise<boolean>) => {
    setBusy(true);
    const done = await task();
    setBusy(false);
    if (done) close();
  };

  if (waiting) {
    return (
      <Dialog open title="Request pending" onClose={close} footer={
        <>
          <Button variant="ghost" size="sm" loading={busy} onClick={() => void run(() => cancelContactRequest(userId))}>Cancel request</Button>
          <Button size="sm" onClick={close}>Done</Button>
        </>
      }>
        <p className="text-[14.5px] text-muted [overflow-wrap:anywhere]">You’ve already sent {name} a contact request. They’ve been notified, and you’ll hear back if they accept.{required && ' You can chat once they do.'}</p>
      </Dialog>
    );
  }
  return (
    <Dialog open title="Send a contact request" onClose={close} footer={
      <>
        <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
        <Button size="sm" loading={busy} onClick={() => void run(() => sendContactRequest(userId, note.trim()))}>Send request</Button>
      </>
    }>
      <p className="mb-3 text-[14.5px] text-muted [overflow-wrap:anywhere]">
        {required && <>{name} only starts new chats with their contacts, so you need to ask first. </>}
        {REQUEST_CAPTION(name)}
      </p>
      <TextArea label="Message (optional)" maxLength={LIMITS.requestNote} value={note} onChange={(e) => setNote(e.target.value)} hint="Sent as your first message when they accept." />
    </Dialog>
  );
}
