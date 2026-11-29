'use client';

import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useEntries } from '@/features/conversations/workspace';
import { LIMITS } from '@/lib/constants';
import { api } from '@/services/api';
import { toast, toastError } from '@/stores/toast';
import type { Message } from '@/types/models';
import { newMessageId } from './repository';

export function ForwardDialog({ sourceId, message, onClose }: { sourceId: string; message: Message; onClose: () => void }) {
  const entries = useEntries().filter((e) => !e.conversation.locked);
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  // Stable IDs: pressing Forward again after a failure cannot duplicate messages.
  const [ids] = useState(() => new Map<string, string>());
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    try {
      const targets = chosen.map((conversationId) => {
        const messageId = ids.get(conversationId) ?? newMessageId(conversationId);
        ids.set(conversationId, messageId);
        return { conversationId, messageId };
      });
      await api('/api/messages/forward', { body: { sourceConversationId: sourceId, messageId: message.id, targets } });
      toast('Forwarded');
      onClose();
    } catch (e) { toastError(e); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open onClose={onClose} title="Forward to"
      footer={<Button size="sm" disabled={!chosen.length} loading={busy} onClick={() => void send()}>Forward{chosen.length > 1 ? ` to ${chosen.length}` : ''}</Button>}>
      <input type="search" className="field mb-2" placeholder="Search conversations" aria-label="Search conversations" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="max-h-72">
        {entries.filter((e) => e.title.toLowerCase().includes(query.trim().toLowerCase())).map((e) => {
          const id = e.conversation.id;
          const selected = chosen.includes(id);
          return (
            <li key={id}>
              <label className="flex min-h-13 cursor-pointer items-center gap-3 rounded-control px-1.5 hover:bg-raised">
                <Avatar name={e.title} src={e.avatarUrl} seed={e.peerId ?? id} size={36} />
                <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={selected}
                  disabled={!selected && chosen.length >= LIMITS.forwardTargets}
                  onChange={() => setChosen(selected ? chosen.filter((c) => c !== id) : [...chosen, id])} />
              </label>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
