'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { TextArea } from '@/components/ui/field';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import { REPORT_REASONS, type ReportReason, type ReportTarget } from '@/lib/reports';
import { api, ClientError } from '@/services/api';
import { toastError } from '@/stores/toast';
import { cn } from '@/utils/cn';
import { closeReport, useReportDialog } from './store';

export function ReportDialog() {
  const target = useReportDialog((s) => s.target);
  // Nothing stays open if the signed-in shell goes away.
  useEffect(() => closeReport, []);
  if (!target) return null;
  return <Body key={target.targetType === 'message' ? target.messageId : target.userId} target={target} />;
}

function Body({ target }: { target: ReportTarget }) {
  const profiles = useProfiles([target.userId]);
  const name = displayNameOf(profiles[target.userId]);
  const blocked = useBlocked();
  const people = usePersonActions();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'received' | 'already' | null>(null);

  const submit = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      const { status } = await api<{ status: 'received' | 'already' }>('/api/reports', { body: { ...target, reason, details: details.trim() } });
      setResult(status);
    } catch (e) { toastError(e instanceof ClientError ? e : null, "Couldn't send that report."); }
    finally { setBusy(false); }
  };

  if (result) {
    const canBlock = blocked !== null && !blocked.includes(target.userId);
    return (
      <Dialog open title={result === 'received' ? 'Report sent' : 'Already reported'} onClose={closeReport} footer={
        <>
          {canBlock && <Button variant="danger" size="sm" onClick={() => { void people.setBlocked(target.userId, true); closeReport(); }}>Block</Button>}
          <Button size="sm" onClick={closeReport}>Done</Button>
        </>
      }>
        <p role="status" className="text-[14.5px] text-muted [overflow-wrap:anywhere]">
          {result === 'received' ? 'The people who run ChatWhisper can now review it.' : 'You’ve reported this before, so nothing new was sent.'}
          {canBlock && ` Reporting doesn’t block ${name}. You can do that now if you like.`}
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog open title={target.targetType === 'message' ? 'Report message' : 'Report person'} onClose={closeReport} footer={
      <>
        <Button variant="ghost" size="sm" onClick={closeReport}>Cancel</Button>
        <Button variant="danger" size="sm" loading={busy} disabled={!reason} onClick={() => void submit()}>Send report</Button>
      </>
    }>
      <p className="text-[14px] text-muted [overflow-wrap:anywhere]">
        {target.targetType === 'message'
          ? `A copy of this one message from ${name}, with your reason, is shared with the people who run ChatWhisper. The rest of the conversation is not.`
          : `${name}’s public profile and your reason are shared with the people who run ChatWhisper. Your conversations are not.`}
        {' '}{name} isn’t told.
      </p>
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-[13px] font-medium text-muted">Reason</legend>
        <div className="divide-y divide-line rounded-surface border border-line bg-surface">
          {(Object.entries(REPORT_REASONS) as Array<[ReportReason, string]>).map(([key, label]) => (
            <label key={key} className={cn('flex min-h-11 cursor-pointer items-center gap-3 px-3 text-[14.5px] has-focus-visible:bg-hover', reason === key && 'font-medium')}>
              <input type="radio" name="report-reason" className="size-4 accent-accent" checked={reason === key} onChange={() => setReason(key)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <TextArea label="Anything else? (optional)" maxLength={LIMITS.reportDetails} value={details} onChange={(e) => setDetails(e.target.value)} />
      </div>
    </Dialog>
  );
}
