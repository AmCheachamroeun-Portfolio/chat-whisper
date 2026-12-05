'use client';

import { doc, getDoc, getDocs, limit, orderBy, query, startAfter } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { ImageViewer, MessageMedia } from '@/features/media/message-media';
import { displayNameOf } from '@/features/profile/names';
import type { Attachment, Message, PublicProfile } from '@/types/models';
import { cn } from '@/utils/cn';
import { MessageText } from './message-bubble';
import { messagesCol, toMessage } from './repository';
import { systemText } from './system-text';

/** Messages shown on each side of the one asked for. */
const AROUND = 8;

/** One old message with its neighbours: at most 1 + 2 × AROUND reads, however far back it is. */
async function around(cid: string, id: string): Promise<Message[] | null> {
  const target = await getDoc(doc(messagesCol(cid), id));
  if (!target.exists()) return null;
  const [before, after] = await Promise.all((['desc', 'asc'] as const).map((direction) =>
    getDocs(query(messagesCol(cid), orderBy('createdAt', direction), startAfter(target), limit(AROUND)))));
  return [...before!.docs.map(toMessage).reverse(), toMessage(target), ...after!.docs.map(toMessage)];
}

/** Shows a message that is further back than the conversation has loaded, without downloading everything between. */
export function ContextDialog({ cid, id, title, uid, profiles, isVisible, onClose }: {
  cid: string;
  id: string;
  title: string;
  uid: string;
  profiles: Record<string, PublicProfile | null>;
  isVisible: (m: Message) => boolean;
  onClose: () => void;
}) {
  const [result, setResult] = useState<Message[] | 'missing' | 'failed' | null>(null);
  const [viewer, setViewer] = useState<Attachment | null>(null);
  const target = useRef<HTMLLIElement>(null);

  useEffect(() => {
    let current = true;
    around(cid, id).then(
      (found) => { if (current) setResult(found ?? 'missing'); },
      () => { if (current) setResult('failed'); },
    );
    return () => { current = false; };
  }, [cid, id]);

  useEffect(() => { target.current?.scrollIntoView({ block: 'center' }); }, [result]);

  const shown = Array.isArray(result) ? result.filter(isVisible) : [];
  const missing = result === 'missing' || (Array.isArray(result) && !shown.some((m) => m.id === id));

  return (
    <Dialog open onClose={onClose} title={title}>
      {result === null ? <div className="flex justify-center py-8"><Spinner label="Loading the message" /></div>
        : result === 'failed' ? <p role="alert" className="text-[14px] text-danger">That part of the conversation couldn’t be loaded. Check your connection.</p>
        : missing ? <p className="text-[14px] text-muted">That message is no longer available.</p>
        : (
          <>
            <p className="mb-3 text-[12.5px] text-faint">This is further back than what is loaded, so it is shown here with the messages around it.</p>
            <ul className="space-y-2">
              {shown.map((m) => (
                <li key={m.id} ref={m.id === id ? target : undefined} aria-current={m.id === id || undefined}
                  className={cn('rounded-[14px] px-3 py-2', m.id === id ? 'bg-accent-soft ring-1 ring-accent-text' : 'bg-surface/80')}>
                  {m.type === 'system' ? <p className="text-center text-[12.5px] text-faint">{systemText(m, uid, profiles)}</p> : (
                    <>
                      <p className="flex justify-between gap-3 text-[12px] text-faint">
                        <span className="truncate font-semibold text-muted">{m.senderId === uid ? 'You' : displayNameOf(profiles[m.senderId])}</span>
                        <time dateTime={new Date(m.createdAt).toISOString()} className="shrink-0">{new Date(m.createdAt).toLocaleString()}</time>
                      </p>
                      {m.deletedAt ? <p className="mt-1 text-[14px] text-faint italic">Message deleted</p> : (
                        <div className="mt-1 space-y-1.5">
                          {m.attachment && <MessageMedia type={m.type} attachment={m.attachment} onOpenImage={setViewer} />}
                          {m.text && <MessageText text={m.text} />}
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      {viewer && <ImageViewer items={[viewer]} startId={viewer.mediaId} onClose={() => setViewer(null)} />}
    </Dialog>
  );
}
