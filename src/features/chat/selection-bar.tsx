'use client';

import { Copy, CornerUpRight, Trash2, X, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { IconButton } from '@/components/ui/button';
import { LIMITS } from '@/lib/constants';

/** Takes the composer's place while messages are selected. Escape leaves selection. */
export function SelectionBar({ count, canCopy, onCopy, onForward, canForward, onDelete, onCancel }: {
  count: number;
  canCopy: boolean;
  canForward: boolean;
  onCopy: () => void;
  onForward?: () => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A dialog or menu on top of the chat gets Escape first.
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], [role="menu"]')) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const action = (label: string, Icon: LucideIcon, enabled: boolean, run: () => void, danger = false) => (
    <IconButton label={label} disabled={!enabled} onClick={run} className={danger ? '!text-danger' : undefined}>
      <Icon className="size-5" strokeWidth={1.75} />
    </IconButton>
  );

  return (
    <div className="pb-safe px-2 pt-1 md:px-3">
      <div role="toolbar" aria-label="Selected messages" className="glass-strong animate-rise mx-auto mb-2 flex max-w-3xl items-center gap-1 rounded-[24px] p-1.5 md:mb-3">
        <IconButton label="Cancel selection" onClick={onCancel}><X className="size-5" /></IconButton>
        <p aria-live="polite" className="min-w-0 flex-1 truncate px-1 text-[14px] font-semibold tabular-nums">
          {count} selected{count >= LIMITS.selection ? ' (the most at once)' : ''}
        </p>
        {action('Copy selected', Copy, canCopy, onCopy)}
        {onForward && action('Forward selected', CornerUpRight, canForward, onForward)}
        {action('Delete selected', Trash2, count > 0, onDelete, true)}
      </div>
    </div>
  );
}
