'use client';

import { create } from 'zustand';
import { localStore } from './outbox';
import { announceStoreChange } from './store-channel';

/** In-memory mirror of drafts so the conversation list can show them. */
export const useDrafts = create<Record<string, string>>(() => ({}));
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export async function loadDraft(cid: string) {
  const known = useDrafts.getState()[cid];
  if (known !== undefined) return known;
  const text = await localStore().then((s) => s.getDraft(cid)).catch(() => '');
  // Anything typed while storage was opening is newer than what was saved.
  const typed = useDrafts.getState()[cid];
  if (typed !== undefined) return typed;
  useDrafts.setState({ [cid]: text });
  return text;
}

/** Restores every saved draft, so the conversation list can show them after a reload. */
export async function hydrateDrafts() {
  const saved = await localStore().then((s) => s.listDrafts()).catch(() => []);
  useDrafts.setState((current) => ({ ...Object.fromEntries(saved.map((d) => [d.conversationId, d.text])), ...current }));
}

export function saveDraft(cid: string, text: string) {
  useDrafts.setState({ [cid]: text });
  clearTimeout(timers.get(cid));
  // Bound now, so a late write can only reach the account that typed it.
  const target = localStore();
  timers.set(cid, setTimeout(() => void target.then(async (s) => {
    await s.saveDraft(cid, text.trim() ? text : '');
    announceStoreChange({ kind: 'draft', cid, text });
  }).catch(() => {}), 350));
}

/** A draft typed in another tab. */
export const receiveDraft = (cid: string, text: string) => useDrafts.setState({ [cid]: text });

export const resetDrafts = () => useDrafts.setState({}, true);
