'use client';

import { getDocs, limit, orderBy, query, startAfter, where, type DocumentData, type DocumentSnapshot, type QuerySnapshot } from 'firebase/firestore';
import { useCallback, useState } from 'react';
import { messagesCol, toMessage } from '@/features/chat/repository';
import { LIMITS } from '@/lib/constants';
import type { ConversationState } from '@/types/models';
import { sharedItems } from './shared-items';
import { SharedMediaView, type SharedKind, type SharedPage } from './shared-media-view';

interface Page extends SharedPage {
  cursor: DocumentSnapshot | null;
}

const empty: Page = { items: [], cursor: null, done: false, loading: false, failed: false, scanned: 0 };

/**
 * What has been shared in a conversation, newest first, one bounded page at a time.
 * Nothing is read until a tab is opened, and previews load only near the screen.
 * Links are found by reading messages and captions here; no address is ever visited.
 */
export function SharedMedia({ cid, state, onShow }: {
  cid: string;
  state: Pick<ConversationState, 'hidden' | 'clearedAt'>;
  onShow: (messageId: string) => void;
}) {
  const [tab, setTab] = useState<SharedKind | null>(null);
  const [pages, setPages] = useState<Partial<Record<SharedKind, Page>>>({});
  const page = tab ? pages[tab] : undefined;
  const { clearedAt } = state;

  const load = useCallback(async (kind: SharedKind, after: DocumentSnapshot | null) => {
    setPages((p) => ({ ...p, [kind]: { ...(p[kind] ?? empty), loading: true, failed: false } }));
    try {
      const size = kind === 'link' ? LIMITS.searchBatch : LIMITS.sharedPage;
      // Links can sit in text messages or in captions, so that tab reads every kind.
      const snapshot: QuerySnapshot<DocumentData> = await getDocs(query(
        messagesCol(cid), ...(kind === 'link' ? [] : [where('type', '==', kind)]), orderBy('createdAt', 'desc'),
        ...(after ? [startAfter(after)] : []), limit(size),
      ));
      const messages = snapshot.docs.map(toMessage);
      // Hidden messages are filtered when shown, so hiding one updates the panel at once.
      const found = sharedItems(messages, kind === 'link' ? 'link' : 'attachment', { hidden: [], clearedAt });
      const oldest = messages.at(-1)?.createdAt ?? 0;
      setPages((p) => {
        const before = p[kind] ?? empty;
        return {
          ...p,
          [kind]: {
            items: [...before.items, ...found], cursor: snapshot.docs.at(-1) ?? before.cursor,
            done: snapshot.docs.length < size || (!!clearedAt && oldest <= clearedAt),
            loading: false, failed: false, scanned: before.scanned + snapshot.docs.length,
          },
        };
      });
    } catch {
      setPages((p) => ({ ...p, [kind]: { ...(p[kind] ?? empty), loading: false, failed: true } }));
    }
  }, [cid, clearedAt]);

  // A tab is read the first time it is opened.
  const choose = (key: SharedKind) => {
    const next = tab === key ? null : key;
    setTab(next);
    if (next && !pages[next]) void load(next, null);
  };

  return (
    <SharedMediaView
      tab={tab} onChoose={choose} onShow={onShow}
      onMore={() => { if (tab) void load(tab, page?.cursor ?? null); }}
      page={page && { ...page, items: page.items.filter((i) => !state.hidden?.includes(i.messageId) && (!clearedAt || i.createdAt > clearedAt)) }}
    />
  );
}
