'use client';

import { getDocs, limit, orderBy, query, startAfter, where, type DocumentSnapshot } from 'firebase/firestore';
import { useCallback, useState } from 'react';
import { Spinner } from '@/components/ui/spinner';
import { messagesCol, toMessage } from '@/features/chat/repository';
import { FileAttachment, ImageAttachment, ImageViewer, MessageMedia } from '@/features/media/message-media';
import { LIMITS } from '@/lib/constants';
import type { Attachment, Message } from '@/types/models';
import { cn } from '@/utils/cn';

type Kind = 'image' | 'file' | 'voice';

const KINDS: Array<[Kind, string, string]> = [['image', 'Photos', 'photos'], ['file', 'Files', 'files'], ['voice', 'Voice', 'voice messages']];

interface Page {
  items: Array<{ id: string; attachment: Attachment }>;
  cursor: DocumentSnapshot | null;
  done: boolean;
  loading: boolean;
  failed: boolean;
}

const empty: Page = { items: [], cursor: null, done: false, loading: false, failed: false };

/**
 * Photos, files and voice messages shared in a conversation, newest first, one page
 * at a time. Nothing is read until a tab is opened; photos load a small preview only
 * when they scroll into view. Messages that were deleted are skipped.
 */
export function SharedMedia({ cid }: { cid: string }) {
  const [tab, setTab] = useState<Kind | null>(null);
  const [pages, setPages] = useState<Partial<Record<Kind, Page>>>({});
  const [viewer, setViewer] = useState<string | null>(null);
  const page = tab ? (pages[tab] ?? empty) : empty;

  const load = useCallback(async (kind: Kind, after: DocumentSnapshot | null) => {
    setPages((p) => ({ ...p, [kind]: { ...(p[kind] ?? empty), loading: true, failed: false } }));
    try {
      const snapshot = await getDocs(query(
        messagesCol(cid), where('type', '==', kind), orderBy('createdAt', 'desc'),
        ...(after ? [startAfter(after)] : []), limit(LIMITS.sharedPage),
      ));
      const found = snapshot.docs.map(toMessage).flatMap((m: Message) => (m.attachment && !m.deletedAt ? [{ id: m.id, attachment: m.attachment }] : []));
      setPages((p) => {
        const before = p[kind] ?? empty;
        return {
          ...p,
          [kind]: {
            items: [...before.items, ...found], cursor: snapshot.docs.at(-1) ?? before.cursor,
            done: snapshot.docs.length < LIMITS.sharedPage, loading: false, failed: false,
          },
        };
      });
    } catch {
      setPages((p) => ({ ...p, [kind]: { ...(p[kind] ?? empty), loading: false, failed: true } }));
    }
  }, [cid]);

  // A tab is read the first time it is opened.
  const choose = (key: Kind) => {
    const next = tab === key ? null : key;
    setTab(next);
    if (next && !pages[next]) void load(next, null);
  };

  const photos = (pages.image?.items ?? []).map((i) => i.attachment);
  const label = KINDS.find(([k]) => k === tab)?.[2] ?? '';

  return (
    <>
      <div className="my-1.5 flex gap-1 rounded-full bg-raised p-1" role="group" aria-label="Shared items">
        {KINDS.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => choose(key)}
            className={cn('h-8 flex-1 rounded-full text-[13.5px] font-medium', tab === key ? 'bg-surface text-ink shadow-bubble' : 'text-muted')}>{name}</button>
        ))}
      </div>
      {tab && (
        <div className="mt-2.5 mb-1.5">
          {page.failed && page.items.length === 0 ? <p role="alert" className="text-[13.5px] text-danger">Couldn’t load shared items.</p>
            : !pages[tab] || (page.loading && page.items.length === 0) ? <div className="flex justify-center py-4"><Spinner label="Loading" /></div>
            : page.items.length === 0 ? <p className="py-3 text-center text-[13.5px] text-faint">No {label} shared yet.</p>
            : tab === 'image' ? (
              <div className="grid grid-cols-3 gap-1">
                {page.items.map((i) => <ImageAttachment key={i.id} attachment={i.attachment} preview onOpen={() => setViewer(i.attachment.mediaId)} className="relative block aspect-square overflow-hidden rounded-[10px] bg-raised" />)}
              </div>
            ) : (
              <ul className="space-y-1.5">
                {page.items.map((i) => (
                  <li key={i.id}>{tab === 'file' ? <FileAttachment attachment={i.attachment} /> : <MessageMedia type="voice" attachment={i.attachment} onOpenImage={() => {}} />}</li>
                ))}
              </ul>
            )}
          {page.items.length > 0 && !page.done && (
            <button type="button" disabled={page.loading} onClick={() => void load(tab, page.cursor)}
              className="mt-2 h-9 w-full rounded-control text-[13.5px] font-medium text-accent-text hover:bg-hover disabled:opacity-60">
              {page.loading ? 'Loading…' : page.failed ? 'Try again' : 'Show more'}
            </button>
          )}
        </div>
      )}
      {viewer && <ImageViewer items={photos} startId={viewer} onClose={() => setViewer(null)} />}
    </>
  );
}
