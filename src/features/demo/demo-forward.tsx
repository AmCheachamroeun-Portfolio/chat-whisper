'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ForwardChoice } from '@/features/chat/forward-choice';
import { LIMITS } from '@/lib/constants';
import type { DemoChat } from './model';

export function DemoForward({ chats, onForward, onClose }: { chats: DemoChat[]; onForward: (targets: string[]) => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <Dialog open onClose={onClose} title="Forward to"
      footer={<Button size="sm" disabled={!chosen.length} onClick={() => onForward(chosen)}>Forward{chosen.length > 1 ? ` to ${chosen.length}` : ''}</Button>}>
      <ul className="max-h-72">
        {chats.map((chat) => {
          const id = chat.conversation.id;
          const selected = chosen.includes(id);
          return (
            <ForwardChoice key={id} id={id} title={chat.title} seed={chat.peerId ?? id} saved={chat.conversation.type === 'saved'}
              selected={selected} full={chosen.length >= LIMITS.forwardTargets}
              onToggle={() => setChosen(selected ? chosen.filter((c) => c !== id) : [...chosen, id])} />
          );
        })}
      </ul>
    </Dialog>
  );
}
