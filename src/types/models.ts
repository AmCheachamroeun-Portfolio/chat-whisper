/** Client-side domain models. Firestore Timestamps are converted to epoch milliseconds. */
export type ConversationType = 'direct' | 'group' | 'saved';
export type GroupRole = 'owner' | 'admin' | 'member';
export type UserMessageType = 'text' | 'image' | 'video' | 'file' | 'voice';
export type MessageType = UserMessageType | 'system';

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  /** Whether people can find you by searching usernames. Missing on older profiles until they are updated. */
  discoverable?: boolean;
  /** Who may read the bio. When 'contacts' it is kept out of this public record. */
  bioVisibility?: BioVisibility;
}

export type BioVisibility = 'everyone' | 'contacts';

/** Who may do something in a group. 'admins' always includes the owner. */
export type GroupAudience = 'all' | 'admins';

export interface GroupPermissions {
  send: GroupAudience;
  edit: GroupAudience;
  add: GroupAudience;
  pin: GroupAudience;
}

export interface Preferences {
  showOnline: boolean;
  showLastSeen: boolean;
  /** Shares when you have read messages, and shows when others have. */
  readReceipts: boolean;
  /** Shows others when you are typing. */
  showTyping: boolean;
  /** 'contacts': only people you have added can start a chat with you or add you to a group. */
  whoCanMessage: 'everyone' | 'contacts';
  allowRequests: boolean;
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
  /** Up to MAX_PINS message references, newest pin first. The messages themselves are read separately. */
  pins: PinRef[];
  /** Groups only. Missing on groups whose owner never changed the defaults. */
  permissions?: GroupPermissions;
  name: string;
  description: string;
  avatarUrl: string | null;
  createdBy: string;
  lastActivityAt: number;
  messageCount: number;
  lastMessage: LastMessage | null;
  hasPendingWrites: boolean;
}

export interface PinRef {
  messageId: string;
  pinnedBy: string;
  pinnedAt: number;
}

export interface Member {
  uid: string;
  role: GroupRole;
  joinedAt: number;
}

/** This person's own position in a conversation. Private: only they can read it. */
export interface ReadState {
  readCount: number;
  lastReadAt: number;
}

/** When someone last read a conversation. Exists only if they share read receipts. */
export interface Receipt {
  uid: string;
  lastReadAt: number;
}

export interface ConversationState {
  pinned: boolean;
  muted: boolean;
  archived: boolean;
  markedUnread: boolean;
  /** Temporary mute: epoch milliseconds when it ends. */
  mutedUntil?: number | null;
  /** "Clear history for me": messages up to this time are no longer shown to this person. */
  clearedAt?: number | null;
  /** Messages this person deleted for themselves. Others still see them. */
  hidden?: string[];
  /** A bundled wallpaper chosen for this conversation. Custom pictures stay on the device. */
  wallpaper?: string | null;
  /** Keep message text out of this conversation's notifications. */
  hidePreview?: boolean;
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
  | 'group_created' | 'member_added' | 'member_joined' | 'member_removed' | 'member_left'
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

export type NotificationType = 'group_added' | 'group_removed' | 'role_changed' | 'ownership' | 'request_accepted' | 'request_received';

/** How a received contact request ended, kept on its notification so the recipient can still read it. */
export type RequestOutcome = 'accepted' | 'declined' | 'cancelled';

/** A pending contact request, visible to the two people it names. */
export interface ContactRequest {
  from: string;
  to: string;
  note: string;
  createdAt: number;
}

export interface AppNotification {
  id: string;
  type: NotificationType;
  conversationId: string;
  conversationName: string;
  actorId: string;
  createdAt: number;
  read: boolean;
  /** Only on `request_received`, once the request is no longer waiting. */
  outcome?: RequestOutcome;
}
