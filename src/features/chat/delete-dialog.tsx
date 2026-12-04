'use client';

import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

/**
 * The two kinds of delete, side by side, so nobody mistakes one for the other.
 * "For me" only changes your own view; "for everyone" removes the content.
 */
export function DeleteDialog({ count, canForEveryone, busy, onForMe, onForEveryone, onClose }: {
  count: number;
  canForEveryone: boolean;
  busy: 'me' | 'everyone' | null;
  onForMe?: () => void;
  onForEveryone: () => void;
  onClose: () => void;
}) {
  const many = count > 1;
  return (
    <Dialog open onClose={onClose} title={many ? `Delete ${count} messages?` : 'Delete message?'}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          {onForMe && <Button variant="secondary" size="sm" loading={busy === 'me'} disabled={busy !== null} onClick={onForMe}>Delete for me</Button>}
          {canForEveryone && <Button variant="danger" size="sm" loading={busy === 'everyone'} disabled={busy !== null} onClick={onForEveryone}>Delete for everyone</Button>}
        </>
      }>
      <div className="space-y-2 text-[14.5px] text-muted">
        {onForMe && <p><strong className="font-semibold text-ink">For me:</strong> {many ? 'they disappear' : 'it disappears'} from your view on all your devices. Others still see {many ? 'them' : 'it'}, and nothing is removed from the server.</p>}
        {canForEveryone && <p><strong className="font-semibold text-ink">For everyone:</strong> the text and any attachment are removed for everyone in this conversation. This can’t be undone.</p>}
      </div>
    </Dialog>
  );
}
