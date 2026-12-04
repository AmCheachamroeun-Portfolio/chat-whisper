'use client';

import { Copy, Link2, Share2, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { GroupInvite } from '@/types/api';
import { copyText } from '@/utils/clipboard';
import { inviteLink } from './pending-invite';

const DAYS: Array<[1 | 7 | 30, string]> = [[1, '1 day'], [7, '7 days'], [30, '30 days']];
const USES: Array<[1 | 10 | 50 | null, string]> = [[1, '1 person'], [10, '10 people'], [50, '50 people'], [null, 'No limit']];
const date = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const select = 'field !min-h-10 !py-1.5';

/** Create, share and revoke invite links. Rendered only for the owner and admins; the server checks again. */
export function InviteLinks({ cid }: { cid: string }) {
  const path = `/api/groups/${cid}/invites`;
  const [open, setOpen] = useState(false);
  const [invites, setInvites] = useState<GroupInvite[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [maxUses, setMaxUses] = useState<1 | 10 | 50 | null>(10);
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<GroupInvite | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<{ invites: GroupInvite[] }>(path).then(
    (r) => { setInvites(r.invites); setFailed(false); },
    () => setFailed(true),
  ), [path]);

  useEffect(() => { if (open) void load(); }, [open, load]);

  const create = async () => {
    setBusy(true);
    try {
      const { code } = await api<{ code: string }>(path, { body: { days, maxUses } });
      setCreated(inviteLink(window.location.origin, code));
      await load();
    } catch (e) { toastError(e); }
    finally { setBusy(false); }
  };

  const copy = (link: string) => copyText(link).then((ok) => (ok ? toast('Invite link copied') : toastError(null, "Couldn't copy. Select the link and copy it.")));

  return (
    <section className="px-3 pb-4">
      <div className="mb-1 flex min-h-8 items-center justify-between px-2">
        <h3 className="text-[13px] font-semibold text-muted">Invite links</h3>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => { setOpen(!open); setCreated(null); }}>{open ? 'Close' : 'Manage'}</Button>
      </div>
      {open && (
        <div className="space-y-3 rounded-[17px] bg-surface/80 px-3 py-3">
          <p className="text-[13px] text-faint">Anyone signed in who has a live link can join and read the group’s history. People you removed can’t use one.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[12.5px] font-medium text-muted">Expires after
              <select className={select} value={days} onChange={(e) => setDays(Number(e.target.value) as 1 | 7 | 30)}>
                {DAYS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="text-[12.5px] font-medium text-muted">Can be used by
              <select className={select} value={maxUses ?? ''} onChange={(e) => setMaxUses(e.target.value ? (Number(e.target.value) as 1 | 10 | 50) : null)}>
                {USES.map(([value, label]) => <option key={label} value={value ?? ''}>{label}</option>)}
              </select>
            </label>
          </div>
          <Button size="sm" className="w-full" loading={busy && !revoking} onClick={() => void create()}><Link2 className="size-4" aria-hidden="true" />Create link</Button>

          {created && (
            <div role="status" className="rounded-[13px] bg-accent-soft p-2.5">
              <p className="text-[12.5px] font-medium">Copy it now. For safety it can’t be shown again.</p>
              <input readOnly value={created} aria-label="New invite link" onFocus={(e) => e.target.select()} className="field mt-1.5 !min-h-9 !py-1 !text-[13px]" />
              <div className="mt-1.5 flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => void copy(created)}><Copy className="size-4" aria-hidden="true" />Copy</Button>
                {typeof navigator.share === 'function' && (
                  <Button size="sm" variant="secondary" onClick={() => void navigator.share({ url: created }).catch(() => {})}><Share2 className="size-4" aria-hidden="true" />Share</Button>
                )}
              </div>
            </div>
          )}

          {failed ? <p role="alert" className="text-[13px] text-danger">Couldn’t load the links. <button type="button" className="font-semibold underline" onClick={() => void load()}>Try again</button></p>
            : !invites ? <div className="flex justify-center py-2"><Spinner label="Loading links" /></div>
            : invites.length === 0 ? <p className="text-center text-[13px] text-faint">No active links.</p>
            : (
              <ul aria-label="Active invite links" className="divide-y divide-line">
                {invites.map((invite) => (
                  <li key={invite.id} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 text-[13px]">
                      <span className="block font-medium">Created {date(invite.createdAt)}, ends {date(invite.expiresAt)}</span>
                      <span className="block text-faint">Used {invite.uses}{invite.maxUses === null ? ' times' : ` of ${invite.maxUses}`}</span>
                    </span>
                    <IconButton label={`Revoke the link created ${date(invite.createdAt)}`} className="!size-9 text-danger" onClick={() => setRevoking(invite)}><Trash2 className="size-4" /></IconButton>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}
      <ConfirmDialog open={!!revoking} title="Revoke this link?" body="It stops working immediately. People who already joined stay in the group." confirmLabel="Revoke" loading={busy}
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          setBusy(true);
          try { await api(path, { method: 'DELETE', body: { inviteId: revoking!.id } }); setRevoking(null); setCreated(null); await load(); }
          catch (e) { toastError(e); }
          finally { setBusy(false); }
        }} />
    </section>
  );
}
