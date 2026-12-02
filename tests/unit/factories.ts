import type { Conversation, Member, Message, Receipt } from '@/types/models';

export const NOON = new Date(2026, 2, 10, 12, 0).getTime();
export const minutes = (n: number) => n * 60_000;

export const message = (id: string, extra: Partial<Message> = {}): Message => ({
  id, senderId: 'alice', type: 'text', text: id, createdAt: NOON, editedAt: null, deletedAt: null,
  replyTo: null, forwarded: false, attachment: null, reactions: {}, system: null, pending: false, ...extra,
});

export const member = (uid: string, extra: Partial<Member> = {}): Member => ({
  uid, role: 'member', joinedAt: 0, ...extra,
});

export const receipt = (uid: string, lastReadAt: number): Receipt => ({ uid, lastReadAt });

export const conversation = (id: string, extra: Partial<Conversation> = {}): Conversation => ({
  id, type: 'direct', memberIds: ['alice', 'bob'], participants: ['alice', 'bob'], locked: false, pins: [], name: '',
  description: '', avatarUrl: null, createdBy: 'alice', lastActivityAt: NOON, messageCount: 0,
  lastMessage: null, hasPendingWrites: false, ...extra,
});
