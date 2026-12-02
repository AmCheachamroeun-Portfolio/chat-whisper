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
  avatarBytes: 4 * 1024 * 1024,
  imageMaxEdge: 1920,
  forwardTargets: 5,
  pins: 5,
  sharedPage: 24,
} as const;

/** Shown wherever the words of a deleted message used to be. */
export const DELETED_PREVIEW = 'Message deleted';

export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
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

export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export const DEFAULT_PREFERENCES = {
  showOnline: true,
  showLastSeen: true,
  readReceipts: true,
  inAppAlerts: true,
  browserNotifications: false,
  messagePreviews: true,
  autoLoadImages: true,
  enterToSend: true,
} as const;

export const SAVED_NAME = 'Saved Messages';
export const savedConversationId = (uid: string): string => `s_${uid}`;

export const directConversationId = (a: string, b: string): string => `d_${[a, b].sort().join('_')}`;
