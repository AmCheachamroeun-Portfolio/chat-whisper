import { getDocs, limit, orderBy, query, startAfter, Timestamp, where, type DocumentData, type DocumentSnapshot, type QuerySnapshot } from 'firebase/firestore';
import { messagesCol, toMessage } from '@/features/chat/repository';
import { LIMITS } from '@/lib/constants';
import { ClientError } from '@/services/api';
import type { FetchPage, HistoryPage } from './use-older-search';

/** One page of a conversation's history from the server, newest first, read with the viewer's own access. */
export const historyPages = (cid: string): FetchPage => async (cursor, to): Promise<HistoryPage> => {
  const snapshot: QuerySnapshot<DocumentData> = await getDocs(query(
    messagesCol(cid),
    ...(to === null ? [] : [where('createdAt', '<=', Timestamp.fromMillis(to))]),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor as DocumentSnapshot)] : []),
    limit(LIMITS.searchBatch),
  ));
  if (snapshot.metadata.fromCache) throw new ClientError('Connect to the internet to search older messages.', 'network');
  return { messages: snapshot.docs.map(toMessage), cursor: snapshot.docs.at(-1) ?? cursor, done: snapshot.docs.length < LIMITS.searchBatch };
};
