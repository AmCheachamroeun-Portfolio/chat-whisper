import { z } from 'zod';
import { AUDIO_MIME_TYPES, FILE_TYPES, IMAGE_MIME_TYPES, LIMITS, VIDEO_MIME_TYPES } from '../constants';
import { REPORT_REASONS, type ReportReason } from '../reports';

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'chatwhisper', 'support', 'help', 'system', 'root',
  'security', 'moderator', 'official', 'settings', 'null', 'undefined',
]);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Use at least 3 characters.')
  .max(20, 'Use 20 characters or fewer.')
  .regex(/^[a-z0-9_]+$/, 'Only letters, numbers and underscores.')
  .refine((v) => !RESERVED_USERNAMES.has(v), 'That username is reserved.');

export const displayNameSchema = z.string().trim().min(1, 'Enter your name.').max(LIMITS.displayName);
export const bioSchema = z.string().trim().max(LIMITS.bio, `Keep it under ${LIMITS.bio} characters.`);

export const emailSchema = z.string().trim().pipe(z.email('Enter a valid email address.'));
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(128)
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.');

/** Firebase UIDs and Firestore auto IDs. Rejects path separators. */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/, 'Invalid identifier.');
export const conversationIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,270}$/, 'Invalid identifier.');

export const createProfileSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  bio: bioSchema.default(''),
});

export const updateProfileSchema = z
  .object({
    username: usernameSchema,
    displayName: displayNameSchema,
    bio: bioSchema,
    avatarMediaId: idSchema.nullable(),
    discoverable: z.boolean(),
    bioVisibility: z.enum(['everyone', 'contacts']),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

export const directConversationSchema = z.object({ peerId: idSchema });

const groupName = z.string().trim().min(1, 'Name the group.').max(LIMITS.groupName);
const groupDescription = z.string().trim().max(LIMITS.groupDescription);

const groupAudience = z.enum(['all', 'admins']);

export const createGroupSchema = z.object({
  name: groupName,
  description: groupDescription.default(''),
  memberIds: z.array(idSchema).min(1, 'Add at least one person.').max(LIMITS.groupMembers - 1),
});

export const groupActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update'),
    name: groupName.optional(),
    description: groupDescription.optional(),
    avatarMediaId: idSchema.nullable().optional(),
  }),
  z.object({ action: z.literal('addMembers'), memberIds: z.array(idSchema).min(1).max(LIMITS.groupMembers - 1) }),
  z.object({ action: z.literal('removeMember'), memberId: idSchema }),
  z.object({ action: z.literal('setRole'), memberId: idSchema, role: z.enum(['admin', 'member']) }),
  z.object({ action: z.literal('transfer'), memberId: idSchema }),
  z.object({ action: z.literal('leave') }),
  z.object({
    action: z.literal('permissions'),
    permissions: z.object({
      send: groupAudience, edit: groupAudience, add: groupAudience, pin: groupAudience,
    }),
  }),
]);
export type GroupAction = z.infer<typeof groupActionSchema>;

export const deleteMessageSchema = z.object({ conversationId: conversationIdSchema, messageId: idSchema });

export const forwardMessageSchema = z.object({
  sourceConversationId: conversationIdSchema,
  messageId: idSchema,
  targets: z
    .array(z.object({ conversationId: conversationIdSchema, messageId: idSchema }))
    .min(1)
    .max(LIMITS.forwardTargets),
});

export const pinMessageSchema = z.object({
  conversationId: conversationIdSchema,
  messageId: idSchema,
  pinned: z.boolean(),
});

export const blockSchema = z.object({ userId: idSchema, blocked: z.boolean() });

const reportFields = {
  userId: idSchema,
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]], 'Choose a reason.'),
  details: z.string().trim().max(LIMITS.reportDetails).default(''),
};
export const reportSchema = z.discriminatedUnion('targetType', [
  z.object({ targetType: z.literal('user'), ...reportFields }),
  z.object({ targetType: z.literal('message'), conversationId: conversationIdSchema, messageId: idSchema, ...reportFields }),
]);

export const requestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('send'), userId: idSchema, note: z.string().trim().max(LIMITS.requestNote).default('') }),
  z.object({ action: z.literal('accept'), userId: idSchema }),
  z.object({ action: z.literal('decline'), userId: idSchema }),
  z.object({ action: z.literal('cancel'), userId: idSchema }),
]);

export const mediaSignSchema = z
  .object({
    purpose: z.enum(['attachment', 'avatar', 'groupAvatar']),
    kind: z.enum(['image', 'video', 'file', 'voice']),
    conversationId: conversationIdSchema.optional(),
    name: z.string().trim().min(1).max(160),
    mime: z.string().max(120),
    size: z.number().int().positive(),
  })
  .superRefine((v, ctx) => {
    const problem = validateUpload(v);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
    if (v.purpose !== 'avatar' && !v.conversationId) {
      ctx.addIssue({ code: 'custom', message: 'A conversation is required.' });
    }
    if (v.purpose !== 'attachment' && v.kind !== 'image') {
      ctx.addIssue({ code: 'custom', message: 'Avatars must be images.' });
    }
  });

export const mediaCompleteSchema = z.object({ mediaId: idSchema });

/** `<conversationId>.<secret>`, as carried in the fragment of an invite link. */
export const inviteCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}\.[A-Za-z0-9_-]{32,64}$/, 'That invite link is not valid.');
export const inviteCreateSchema = z.object({
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  maxUses: z.union([z.literal(1), z.literal(10), z.literal(50), z.null()]),
});
export const inviteRevokeSchema = z.object({ inviteId: idSchema });
export const inviteCodeBodySchema = z.object({ code: inviteCodeSchema });

/** A Firebase Installation ID, which is how Cloud Messaging addresses one browser. */
export const pushDeviceSchema = z.object({ fid: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Invalid device.') });
export const pushNotifySchema = z.object({ conversationId: conversationIdSchema, messageId: idSchema });

export const extensionOf = (name: string): string => name.split('.').pop()?.toLowerCase() ?? '';

export const baseMime = (mime: string): string => mime.split(';')[0]!.trim().toLowerCase();

/** Returns a user-facing problem with an upload, or null when it is acceptable. */
export function validateUpload(file: {
  kind: 'image' | 'video' | 'file' | 'voice';
  purpose?: 'attachment' | 'avatar' | 'groupAvatar';
  name: string;
  mime: string;
  size: number;
}): string | null {
  const mime = baseMime(file.mime);
  const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
  if (file.size <= 0) return 'That file is empty.';
  if (file.kind === 'image') {
    const max = file.purpose && file.purpose !== 'attachment' ? LIMITS.avatarBytes : LIMITS.imageBytes;
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(mime)) return 'Use a JPEG, PNG, WebP or GIF image.';
    return file.size > max ? `Images must be ${mb(max)} or smaller.` : null;
  }
  if (file.kind === 'video') {
    if (!(VIDEO_MIME_TYPES as readonly string[]).includes(mime)) return 'Use an MP4, WebM or MOV video.';
    return file.size > LIMITS.videoBytes ? `Videos must be ${mb(LIMITS.videoBytes)} or smaller.` : null;
  }
  if (file.kind === 'voice') {
    if (!(AUDIO_MIME_TYPES as readonly string[]).includes(mime)) return 'This audio format is not supported.';
    return file.size > LIMITS.voiceBytes ? `Voice messages must be ${mb(LIMITS.voiceBytes)} or smaller.` : null;
  }
  if (!FILE_TYPES[extensionOf(file.name)]) {
    return `That file type isn't allowed. Supported: ${Object.keys(FILE_TYPES).join(', ')}.`;
  }
  return file.size > LIMITS.fileBytes ? `Files must be ${mb(LIMITS.fileBytes)} or smaller.` : null;
}
