'use client';

import { useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/field';
import { sharedItems } from '@/features/conversations/shared-items';
import { SharedMediaView, type SharedKind } from '@/features/conversations/shared-media-view';
import { Swatch } from '@/features/settings/appearance-controls';
import { WALLPAPERS } from '@/lib/theme';
import { cn } from '@/utils/cn';
import { visibleMessages, type DemoChat } from './model';
import type { DemoActions } from './use-demo-actions';

const choice = 'w-16 shrink-0 rounded-[14px] border bg-surface/85 p-1 text-center text-[12px] font-medium';

/** Conversation settings and shared items, worked out from what is in this tab. */
export function DemoDetails({ chat, actions, onShow, onClose }: {
  chat: DemoChat;
  actions: DemoActions;
  onShow: (messageId: string) => void;
  onClose: () => void;
}) {
  const cid = chat.conversation.id;
  const [tab, setTab] = useState<SharedKind | null>('image');
  const newestFirst = [...visibleMessages(chat)].reverse();
  const items = !tab ? [] : tab === 'link'
    ? sharedItems(newestFirst.filter((m) => m.type === 'text'), 'link', chat.state)
    : sharedItems(newestFirst.filter((m) => m.type === tab), 'attachment', chat.state);

  return (
    <Dialog open onClose={onClose} title={chat.title}>
      <div className="divide-y divide-line">
        <Switch label="Pin to top" checked={chat.state.pinned} onChange={(pinned) => actions.setState(cid, { pinned })} />
        <Switch label="Mute" checked={chat.state.muted} onChange={(muted) => actions.setState(cid, { muted })} />
      </div>

      <h3 className="mt-4 mb-2 text-[13px] font-semibold text-muted">Wallpaper for this chat</h3>
      <div className="flex gap-2 overflow-x-auto p-0.5" role="group" aria-label="Wallpaper for this chat">
        <button type="button" aria-pressed={!chat.state.wallpaper} onClick={() => actions.setState(cid, { wallpaper: null })}
          className={cn(choice, !chat.state.wallpaper ? 'border-accent ring-1 ring-accent' : 'border-line')}>
          <span aria-hidden="true" className="flex aspect-[3/4] items-center justify-center rounded-[11px] border border-dashed border-line-strong text-faint">App</span>
          Default
        </button>
        {WALLPAPERS.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={chat.state.wallpaper === id} onClick={() => actions.setState(cid, { wallpaper: id })}
            className={cn(choice, chat.state.wallpaper === id ? 'border-accent ring-1 ring-accent' : 'border-line')}>
            <Swatch wallpaper={id} />{name}
          </button>
        ))}
      </div>

      <h3 className="mt-4 mb-1 text-[13px] font-semibold text-muted">Shared in this chat</h3>
      <SharedMediaView tab={tab} onChoose={(next) => setTab(tab === next ? null : next)} onShow={onShow}
        page={tab ? { items, done: true, loading: false, failed: false, scanned: 0 } : undefined} />
    </Dialog>
  );
}
