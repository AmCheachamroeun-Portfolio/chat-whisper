/** Client-side domain models. Firestore Timestamps are converted to epoch milliseconds. */
export type ConversationType = 'direct' | 'group';
export type GroupRole = 'owner' | 'admin' | 'member';
export type UserMessageType = 'text' | 'image' | 'file' | 'voice';
export type MessageType = UserMessageType | 'system';

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
}

export interface Preferences {
  showOnline: boolean;
  showLastSeen: boolean;
  inAppAlerts: boolean;
  browserNotifications: boolean;
  messagePreviews: boolean;
  autoLoadImages: boolean;
  enterToSend: boolean;
}

export interface LastMessage {
  id: string;
  senderId: string;
  type: MessageType;
  text: string;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  memberIds: string[];
  /** Direct conversations only: both original participants, kept after one leaves. */
  participants: string[];
  /** Direct conversations only: sending is disabled because one side blocked or left. */
  locked: boolean;
  name: string;
  description: string;
  avatarUrl: string | null;
  createdBy: string;
  lastActivityAt: number;
  messageCount: number;
  lastMessage: LastMessage | null;
  hasPendingWrites: boolean;
}

export interface Member {
  uid: string;
  role: GroupRole;
  joinedAt: number;
  readCount: number;
  lastReadAt: number;
}

export interface ConversationState {
  pinned: boolean;
  muted: boolean;
  archived: boolean;
  markedUnread: boolean;
}

export interface Attachment {
  mediaId: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  /** Seconds. Voice messages only. */
  duration: number | null;
}

export interface ReplyRef {
  id: string;
  senderId: string;
  type: UserMessageType;
  preview: string;
}

export type SystemEvent =
  | 'group_created' | 'member_added' | 'member_removed' | 'member_left'
  | 'role_admin' | 'role_member' | 'ownership_transferred' | 'group_updated';

export interface Message {
  id: string;
  senderId: string;
  type: MessageType;
  text: string;
  createdAt: number;
  editedAt: number | null;
  deletedAt: number | null;
  replyTo: ReplyRef | null;
  forwarded: boolean;
  attachment: Attachment | null;
  reactions: Record<string, string>;
  system: { event: SystemEvent; targetId: string | null } | null;
  /** True while the server has not yet acknowledged the write. */
  pending: boolean;
  failed?: boolean;
}

export type NotificationType = 'group_added' | 'group_removed' | 'role_changed' | 'ownership';

export interface AppNotification {
  id: string;
  type: NotificationType;
  conversationId: string;
  conversationName: string;
  actorId: string;
  createdAt: number;
  read: boolean;
}
