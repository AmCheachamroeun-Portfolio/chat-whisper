/**
 * Tells this account's other open tabs that something on the device changed.
 * Only a note of what changed is sent; each tab reads its own copy.
 */
export type StoreChange = { kind: 'outbox' } | { kind: 'draft'; cid: string; text: string };

let channel: BroadcastChannel | null = null;

export function openStoreChannel(uid: string, onChange: (change: StoreChange) => void) {
  closeStoreChannel();
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  channel = new BroadcastChannel(`cw-store-${uid}`);
  channel.onmessage = (event: MessageEvent<StoreChange>) => onChange(event.data);
}

export function closeStoreChannel() {
  channel?.close();
  channel = null;
}

export const announceStoreChange = (change: StoreChange) => channel?.postMessage(change);
