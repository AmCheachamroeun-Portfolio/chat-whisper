'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextArea } from '@/components/ui/field';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import { requestAction, sendContactRequest, useRequestDialog, useRequests } from './store';

/** Offered when someone only starts new chats with their contacts, and from profiles. */
export function RequestDialog() {
  const userId = useRequestDialog((s) => s.userId);
  if (!userId) return null;
  return <Body key={userId} userId={userId} />;
}

function Body({ userId }: { userId: string }) {
  const profiles = useProfiles([userId]);
  const name = displayNameOf(profiles[userId]);
  const waiting = useRequests((s) => s.outgoing.some((r) => r.to === userId));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => useRequestDialog.setState({ userId: null });
  const run = async (task: () => Promise<boolean>) => {
    setBusy(true);
    const done = await task();
    setBusy(false);
    if (done) close();
  };

  if (waiting) {
    return (
      <Dialog open title="Request waiting" onClose={close} footer={
        <>
          <Button variant="ghost" size="sm" loading={busy} onClick={() => void run(async () => !!(await requestAction('cancel', userId)))}>Cancel request</Button>
          <Button size="sm" onClick={close}>Done</Button>
        </>
      }>
        <p className="text-[14.5px] text-muted [overflow-wrap:anywhere]">You’ve already sent {name} a request. You can chat once they accept.</p>
      </Dialog>
    );
  }
  return (
    <Dialog open title="Send a request" onClose={close} footer={
      <>
        <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
        <Button size="sm" loading={busy} onClick={() => void run(() => sendContactRequest(userId, note.trim()))}>Send request</Button>
      </>
    }>
      <p className="mb-3 text-[14.5px] text-muted [overflow-wrap:anywhere]">If {name} accepts, you’re added to each other’s contacts and can chat.</p>
      <TextArea label="Message (optional)" maxLength={LIMITS.requestNote} value={note} onChange={(e) => setNote(e.target.value)} hint="Sent as your first message when they accept." />
    </Dialog>
  );
}
