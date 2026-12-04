'use client';

import { CornerUpRight, Link2 } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { FileAttachment, ImageAttachment, ImageViewer, MessageMedia } from '@/features/media/message-media';
import { cn } from '@/utils/cn';
import { formatDayLabel } from '@/utils/format';
import { linkHost, type SharedItem } from './shared-items';

export type SharedKind = 'image' | 'video' | 'file' | 'voice' | 'link';

const KINDS: Array<[SharedKind, string, string]> = [
  ['image', 'Photos', 'photos'], ['video', 'Videos', 'videos'], ['file', 'Files', 'files'], ['voice', 'Voice', 'voice messages'], ['link', 'Links', 'links'],
];

export interface SharedPage {
  items: SharedItem[];
  done: boolean;
  loading: boolean;
  failed: boolean;
  /** For links: how many text messages have been read so far. */
  scanned: number;
}

/** Tabs and lists of shared items. Where the items come from is the caller's business. */
export function SharedMediaView({ tab, page, onChoose, onMore, onShow }: {
  tab: SharedKind | null;
  /** Undefined until the open tab has been asked for. */
  page: SharedPage | undefined;
  onChoose: (kind: SharedKind) => void;
  onMore?: () => void;
  onShow: (messageId: string) => void;
}) {
  const [viewer, setViewer] = useState<string | null>(null);
  const visible = page?.items ?? [];
  const photos = tab === 'image' ? visible.flatMap((i) => i.attachment ?? []) : [];
  const label = KINDS.find(([k]) => k === tab)?.[2] ?? '';
  const show = (messageId: string) => { setViewer(null); onShow(messageId); };
  const showButton = (item: SharedItem) => (
    <IconButton label="Show in chat" className="!size-9 shrink-0" onClick={() => show(item.messageId)}><CornerUpRight className="size-4" /></IconButton>
  );

  return (
    <>
      <div className="my-1.5 flex gap-0.5 rounded-full bg-raised p-1" role="group" aria-label="Shared items">
        {KINDS.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => onChoose(key)}
            className={cn('h-8 flex-auto rounded-full px-1 text-[12.5px] font-medium', tab === key ? 'bg-surface text-ink shadow-bubble' : 'text-muted')}>{name}</button>
        ))}
      </div>
      {tab && (
        <div className="mt-2.5 mb-1.5">
          {page?.failed && page.items.length === 0 ? <p role="alert" className="text-[13.5px] text-danger">Couldn’t load shared items. Check your connection.</p>
            : !page || (page.loading && page.items.length === 0) ? <div className="flex justify-center py-4"><Spinner label="Loading" /></div>
            : visible.length === 0 ? <p className="py-3 text-center text-[13.5px] text-faint">{page.done ? `No ${label} shared yet.` : `No ${label} found so far.`}</p>
            : tab === 'image' ? (
              <div className="grid grid-cols-3 gap-1">
                {visible.map((i) => i.attachment && <ImageAttachment key={i.key} attachment={i.attachment} preview onOpen={() => setViewer(i.attachment!.mediaId)} className="relative block aspect-square overflow-hidden rounded-[10px] bg-raised" />)}
              </div>
            ) : (
              <ul className="space-y-1.5">
                {visible.map((i) => (
                  <li key={i.key} className="flex items-center gap-1">
                    <div className="min-w-0 flex-1">
                      {i.link ? (
                        <a href={i.link} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-3 rounded-[14px] bg-canvas/75 p-2.5 hover:bg-canvas">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-accent-soft text-accent-text"><Link2 className="size-4" aria-hidden="true" /></span>
                          <span className="min-w-0">
                            <span className="block truncate text-[14px] font-medium">{linkHost(i.link)}</span>
                            <span className="block truncate text-[12px] text-muted">{i.link}</span>
                          </span>
                        </a>
                      ) : tab === 'file' ? <FileAttachment attachment={i.attachment!} />
                        : <MessageMedia type={tab === 'video' ? 'video' : 'voice'} attachment={i.attachment!} onOpenImage={() => {}} />}
                      <p className="px-1 pt-0.5 text-[11.5px] text-faint">{formatDayLabel(i.createdAt)}</p>
                    </div>
                    {showButton(i)}
                  </li>
                ))}
              </ul>
            )}
          {tab === 'link' && !!onMore && !!page?.scanned && (
            <p className="mt-2 text-center text-[12px] text-faint">{page.done ? 'All text messages checked.' : `Checked the newest ${page.scanned} text messages.`} Links in captions aren’t listed.</p>
          )}
          {onMore && page && !page.done && (page.scanned > 0 || page.failed) && (
            <button type="button" disabled={page.loading} onClick={onMore}
              className="mt-2 h-9 w-full rounded-control text-[13.5px] font-medium text-accent-text hover:bg-hover disabled:opacity-60">
              {page.loading ? 'Loading…' : page.failed ? 'Try again' : tab === 'link' ? 'Check older messages' : 'Show more'}
            </button>
          )}
        </div>
      )}
      {viewer && <ImageViewer items={photos} startId={viewer} onClose={() => setViewer(null)}
        onShow={(mediaId) => { const item = visible.find((i) => i.attachment?.mediaId === mediaId); if (item) show(item.messageId); }} />}
    </>
  );
}
