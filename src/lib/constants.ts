export const APP_NAME = 'ChatWhisper';
export const TAGLINE = 'Conversations, beautifully connected.';

export const LIMITS = {
  messageLength: 4000,
  previewLength: 140,
  messagePage: 30,
  conversationPage: 40,
  groupMembers: 50,
  groupName: 60,
  groupDescription: 200,
  displayName: 50,
  bio: 160,
  contactSearch: 20,
  imageBytes: 8 * 1024 * 1024,
  fileBytes: 10 * 1024 * 1024,
  voiceBytes: 10 * 1024 * 1024,
  voiceSeconds: 300,
  videoBytes: 25 * 1024 * 1024,
  avatarBytes: 4 * 1024 * 1024,
  imageMaxEdge: 1920,
  forwardTargets: 5,
  pins: 5,
  /** Chats one person can pin; each outside the loaded list needs a listener of its own. */
  pinnedChats: 50,
  sharedPage: 24,
  /** Messages one person can delete for themselves in one conversation. */
  hiddenMessages: 500,
  /** Messages that can be selected for a bulk action. */
  selection: 30,
  /** Older pages fetched automatically to reach a referenced message. */
  seekPages: 10,
  searchBatch: 100,
  /** Conversations one "check online" press reads from. */
  searchChats: 10,
  exportMessages: 2000,
  activeInvites: 10,
  /** Contact requests one person can have waiting for an answer. */
  outgoingRequests: 50,
  /** Characters in the note sent with a contact request. */
  requestNote: 200,
  /** Characters of extra detail in a report. */
  reportDetails: 500,
  pushDevices: 5,
} as const;

/** Shown wherever the words of a deleted message used to be. */
export const DELETED_PREVIEW = 'Message deleted';

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const VIDEO_MIME_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const AUDIO_MIME_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/aac'] as const;

/** Extension → MIME. HTML, SVG and executables are deliberately excluded. */
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export const DEFAULT_GROUP_PERMISSIONS = { send: 'all', edit: 'admins', add: 'admins', pin: 'admins' } as const;

export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export const DEFAULT_PREFERENCES = {
  showOnline: true,
  showLastSeen: true,
  readReceipts: true,
  showTyping: true,
  /** Who may open a new chat with you or add you to a group. */
  whoCanMessage: 'everyone',
  /** Whether people can send you contact requests. */
  allowRequests: true,
  inAppAlerts: true,
  browserNotifications: false,
  messagePreviews: true,
  autoLoadImages: true,
  enterToSend: true,
} as const;

export const SAVED_NAME = 'Saved Messages';
export const savedConversationId = (uid: string): string => `s_${uid}`;

export const directConversationId = (a: string, b: string): string => `d_${[a, b].sort().join('_')}`;
