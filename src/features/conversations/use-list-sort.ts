'use client';

import { useSyncExternalStore } from 'react';
import type { ConversationSort } from '@/features/chat/model';

const KEY = 'cw:sort';
const listeners = new Set<() => void>();
/** Used when this browser refuses storage. */
let fallback: ConversationSort = 'recent';

function read(): ConversationSort {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'unread' || saved === 'name' ? saved : saved === 'recent' ? 'recent' : fallback;
  } catch {
    return fallback;
  }
}

function write(value: ConversationSort) {
  fallback = value;
  try { localStorage.setItem(KEY, value); } catch {}
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** How the conversation list is ordered, remembered on this device. */
export function useListSort() {
  return [useSyncExternalStore(subscribe, read, () => 'recent' as const), write] as const;
}
