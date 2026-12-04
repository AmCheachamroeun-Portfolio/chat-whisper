/** Fictional data and pure updates for the guest demo. Nothing here talks to a server. */
import { previewText, type ListEntry } from '@/features/chat/model';
import type { Attachment, Member, Receipt, Message, PublicProfile } from '@/types/models';

export const DEMO_UID = 'you';

const person = (uid: string, displayName: string, username: string, bio = ''): PublicProfile =>
  ({ uid, displayName, username, bio, avatarUrl: null });

export const DEMO_PROFILES: Record<string, PublicProfile> = {
  you: person('you', 'Sam Rivera', 'sam'),
  mina: person('mina', 'Mina Okafor', 'mina', 'Maps, coffee, early starts.'),
  dara: person('dara', 'Dara Sok', 'dara'),
  jonas: person('jonas', 'Jonas Lindqvist', 'jonas'),
  amara: person('amara', 'Amara Diallo', 'amara'),
};

/** Files that ship with the demo, by media ID. */
export const DEMO_FILES: Record<string, string> = {
  'demo:ridge-morning': '/demo/ridge-morning.svg',
  'demo:north-gate': '/demo/north-gate.svg',
  'demo:ridge-route': '/demo/ridge-route.txt',
};

export interface DemoChat extends ListEntry {
  peerId: string | null;
  avatarUrl: null;
  members: Member[];
  /** When each person last read the chat. Everyone shares receipts in the demo. */
  reads: Receipt[];
  messages: Message[];
}

const MINUTE = 60_000;

export const demoMessage = (id: string, senderId: string, text: string, createdAt: number, extra: Partial<Message> = {}): Message => ({
  id, senderId, type: 'text', text, createdAt, editedAt: null, deletedAt: null, replyTo: null,
  forwarded: false, attachment: null, reactions: {}, system: null, pending: false, ...extra,
});

const picture = (name: string, mediaId: string): Attachment =>
  ({ mediaId, name, mime: 'image/svg+xml', size: 1400, width: 1200, height: 900, duration: null });

/** Recomputes the summary a list row shows from the messages themselves. */
export function summarise(chat: DemoChat): DemoChat {
  const last = [...chat.messages].reverse().find((m) => m.type !== 'system');
  return {
    ...chat,
    conversation: {
      ...chat.conversation,
      messageCount: chat.messages.length,
      lastActivityAt: chat.messages.at(-1)?.createdAt ?? chat.conversation.lastActivityAt,
      lastMessage: last ? {
        id: last.id, senderId: last.senderId, type: last.type,
        text: last.deletedAt ? 'Message deleted' : previewText(last.type, last.text, last.attachment?.name),
      } : null,
    },
  };
}

/** A private place for notes: one member, no replies. */
function savedChat(messages: Message[], now: number): DemoChat {
  return summarise({
    peerId: null, avatarUrl: null, title: 'Saved Messages', unread: 0, messages,
    state: { pinned: false, muted: false, archived: false, markedUnread: false },
    members: [{ uid: DEMO_UID, role: 'member', joinedAt: now - 9000 * MINUTE }],
    reads: [{ uid: DEMO_UID, lastReadAt: now }],
    conversation: {
      id: 'saved', type: 'saved', memberIds: [DEMO_UID], participants: [], locked: false, pins: [],
      name: '', description: '', avatarUrl: null, createdBy: DEMO_UID,
      lastActivityAt: now, messageCount: messages.length, lastMessage: null, hasPendingWrites: false,
    },
  });
}

function chat(options: {
  id: string; title: string; peerId?: string; others: string[]; messages: Message[];
  unread?: number; pinned?: boolean; muted?: boolean; pins?: string[]; now: number;
}): DemoChat {
  const { id, title, peerId = null, others, messages, now } = options;
  const unread = options.unread ?? 0;
  const memberIds = [DEMO_UID, ...others];
  const seenUntil = messages.at(-1)?.createdAt ?? now;
  return summarise({
    peerId, avatarUrl: null, title, unread, messages,
    state: { pinned: !!options.pinned, muted: !!options.muted, archived: false, markedUnread: false },
    members: memberIds.map((uid, i) => ({
      uid, role: !peerId && i === 1 ? 'owner' : 'member', joinedAt: now - 9000 * MINUTE,
    })),
    reads: memberIds.map((uid) => ({
      uid, lastReadAt: uid === DEMO_UID ? (messages.at(-1 - unread)?.createdAt ?? seenUntil) : seenUntil,
    })),
    conversation: {
      id, type: peerId ? 'direct' : 'group', memberIds, participants: peerId ? memberIds : [], locked: false,
      pins: (options.pins ?? []).map((messageId) => ({ messageId, pinnedBy: others[0]!, pinnedAt: now })),
      name: peerId ? '' : title, description: '', avatarUrl: null, createdBy: others[0]!,
      lastActivityAt: now, messageCount: messages.length, lastMessage: null, hasPendingWrites: false,
    },
  });
}

export function createDemo(now: number): DemoChat[] {
  const ago = (minutes: number) => now - minutes * MINUTE;
  const day = 24 * 60;
  const gate = demoMessage('h4', DEMO_UID, 'Yes. Seven at the north gate works for me.', ago(31), { reactions: { mina: '👍', dara: '👍' } });
  return [
    chat({
      id: 'hikers', title: 'Weekend hikers', others: ['mina', 'dara', 'jonas'], pinned: true, pins: ['h4'], now,
      messages: [
        demoMessage('h1', 'mina', '', ago(day + 90), { type: 'system', system: { event: 'group_created', targetId: null } }),
        demoMessage('h2', 'jonas', '', ago(day + 70), { type: 'image', attachment: picture('ridge-morning.svg', 'demo:ridge-morning'), text: 'The view from last time, in case anyone needs convincing.' }),
        demoMessage('h3', 'mina', 'The forecast looks clear for Saturday. Early start?', ago(34)),
        gate,
        demoMessage('h5', 'dara', '', ago(24), { type: 'file', attachment: { mediaId: 'demo:ridge-route', name: 'ridge-route.txt', mime: 'text/plain', size: 368, width: null, height: null, duration: null } }),
        demoMessage('h6', 'dara', 'I’ll bring the map', ago(23), { replyTo: { id: gate.id, senderId: DEMO_UID, type: 'text', preview: gate.text } }),
      ],
    }),
    chat({
      id: 'mina', title: 'Mina Okafor', peerId: 'mina', others: ['mina'], unread: 2, now,
      messages: [
        demoMessage('m1', DEMO_UID, 'Did you make it to the gate yesterday?', ago(190)),
        demoMessage('m2', 'mina', '', ago(66), { type: 'image', attachment: picture('north-gate.svg', 'demo:north-gate') }),
        demoMessage('m3', 'mina', 'Found it. The path starts just behind it.', ago(65)),
      ],
    }),
    chat({
      id: 'studio', title: 'Studio team', others: ['amara', 'jonas'], now,
      messages: [
        demoMessage('s1', 'amara', 'Can someone check the draft before Friday?', ago(300)),
        demoMessage('s2', DEMO_UID, 'Draft is in the folder, with my notes at the top.', ago(120), { editedAt: ago(118) }),
        demoMessage('s3', 'jonas', 'https://example.com/shared-notes has the older version for comparison.', ago(110)),
        demoMessage('s4', DEMO_UID, 'Perfect, thank you.', ago(100), { reactions: { amara: '❤️' } }),
      ],
    }),
    savedChat([
      demoMessage('v1', DEMO_UID, 'Packing list: water, a warm layer, the printed route.', ago(day + 20)),
      demoMessage('v2', DEMO_UID, 'Trail conditions: https://example.com/trail-report', ago(day + 5)),
      demoMessage('v3', DEMO_UID, '', ago(150), { type: 'image', forwarded: true, attachment: picture('north-gate.svg', 'demo:north-gate') }),
    ], ago(150)),
    chat({
      id: 'jonas', title: 'Jonas Lindqvist', peerId: 'jonas', others: ['jonas'], muted: true, now,
      messages: [demoMessage('j1', 'jonas', 'No rush on this. Tell me when you have a quiet hour.', ago(day + 200))],
    }),
    chat({
      id: 'amara', title: 'Amara Diallo', peerId: 'amara', others: ['amara'], now,
      messages: [
        demoMessage('a1', DEMO_UID, 'Thursday at six?', ago(2 * day + 60)),
        demoMessage('a2', 'amara', 'See you on Thursday', ago(2 * day + 40)),
      ],
    }),
  ];
}

export const updateChat = (chats: DemoChat[], id: string, change: (chat: DemoChat) => DemoChat) =>
  chats.map((c) => (c.conversation.id === id ? change(c) : c));

export const appendMessage = (chats: DemoChat[], id: string, message: Message, unreadStep = 0) =>
  updateChat(chats, id, (c) => summarise({ ...c, messages: [...c.messages, message], unread: c.unread + unreadStep }));

export const changeMessage = (chats: DemoChat[], id: string, messageId: string, change: (m: Message) => Message) =>
  updateChat(chats, id, (c) => summarise({ ...c, messages: c.messages.map((m) => (m.id === messageId ? change(m) : m)) }));

export const deleted = (message: Message, at: number): Message =>
  ({ ...message, text: '', attachment: null, reactions: {}, deletedAt: at });

export const reacted = (message: Message, uid: string, emoji: string | null): Message => {
  const others = Object.fromEntries(Object.entries(message.reactions).filter(([id]) => id !== uid));
  return { ...message, reactions: emoji ? { ...others, [uid]: emoji } : others };
};

export const REPLIES = [
  'That sounds good to me.',
  'Ha, I was just about to say that.',
  'Let me check and get back to you.',
  'Yes, count me in.',
  'Nice. Send a photo if you get one.',
];

export const pinMessage = (chats: DemoChat[], id: string, messageId: string, pinned: boolean, at: number) =>
  updateChat(chats, id, (c) => {
    const others = c.conversation.pins.filter((p) => p.messageId !== messageId);
    return { ...c, conversation: { ...c.conversation, pins: pinned ? [{ messageId, pinnedBy: DEMO_UID, pinnedAt: at }, ...others] : others } };
  });

export const changeState = (chats: DemoChat[], id: string, patch: Partial<DemoChat['state']>) =>
  updateChat(chats, id, (c) => ({ ...c, state: { ...c.state, ...patch } }));

/** "Delete for me": the message stays for everyone else. */
export const hideMessage = (chats: DemoChat[], id: string, messageId: string) =>
  updateChat(chats, id, (c) => ({ ...c, state: { ...c.state, hidden: [...(c.state.hidden ?? []), messageId] } }));

export const forwardedCopy = (message: Message, id: string, at: number): Message =>
  demoMessage(id, DEMO_UID, message.text, at, { type: message.type, attachment: message.attachment, forwarded: true });

export const visibleMessages = (chat: DemoChat) => chat.messages.filter((m) => !chat.state.hidden?.includes(m.id));
