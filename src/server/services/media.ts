import 'server-only';
import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import { FILE_TYPES, LIMITS } from '@/lib/constants';
import { baseMime, extensionOf, type mediaSignSchema } from '@/lib/validation/schemas';
import { canEditGroup, canSendMessages } from '@/features/groups/permissions';
import type { z } from 'zod';
import { cloudinaryClient } from '../cloudinary';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';

const DOWNLOAD_TTL_SECONDS = 600;
const media = () => adminDb().collection('media');

async function assertCanUpload(uid: string, input: z.output<typeof mediaSignSchema>) {
  if (input.purpose === 'avatar') return;
  const ref = adminDb().collection('conversations').doc(input.conversationId!);
  const [conversation, member] = await adminDb().getAll(ref, ref.collection('members').doc(uid));
  if (!conversation!.data()?.memberIds.includes(uid)) throw forbidden();
  const data = conversation!.data()!;
  const role = member!.data()?.role;
  if (input.purpose === 'attachment') {
    if (data.locked || (data.type === 'group' && !canSendMessages(role, data.permissions))) {
      throw forbidden("You can't send messages in this conversation.");
    }
  }
  if (input.purpose === 'groupAvatar') {
    if (data.type !== 'group' || !role || !canEditGroup(role, data.permissions)) throw forbidden();
  }
}

/** Issues a one-off signed upload. The browser never sees the API secret. */
export async function signUpload(uid: string, input: z.output<typeof mediaSignSchema>) {
  const { sdk, env } = cloudinaryClient();
  await assertCanUpload(uid, input);

  const ref = media().doc();
  // Cloudinary stores both video and audio under its "video" resource type.
  const resourceType = input.kind === 'image' ? 'image' : input.kind === 'file' ? 'raw' : 'video';
  // Chat attachments are never publicly deliverable. Profile pictures are public by design.
  const deliveryType = input.purpose === 'attachment' ? 'authenticated' : 'upload';
  const extension = input.kind === 'file' ? `.${extensionOf(input.name)}` : '';
  const publicId = `chatwhisper/${input.purpose}/${ref.id}${extension}`;
  const mime = input.kind === 'file' ? FILE_TYPES[extensionOf(input.name)]! : baseMime(input.mime);

  await ref.create({
    ownerId: uid,
    purpose: input.purpose,
    kind: input.kind,
    conversationId: input.conversationId ?? null,
    publicId,
    resourceType,
    deliveryType,
    name: input.name,
    mime,
    bytes: input.size,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
  });

  const params: Record<string, string | number> = {
    overwrite: 'false',
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    type: deliveryType,
  };
  if (input.kind === 'image') params.allowed_formats = 'jpg,png,webp,gif';
  if (input.kind === 'video') params.allowed_formats = 'mp4,webm,mov';
  const signature = sdk.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET);

  return {
    mediaId: ref.id,
    uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
    fields: { ...params, api_key: env.CLOUDINARY_API_KEY, signature },
  };
}

const maxBytes = (m: DocumentData) =>
  m.purpose !== 'attachment' ? LIMITS.avatarBytes
    : m.kind === 'image' ? LIMITS.imageBytes
    : m.kind === 'voice' ? LIMITS.voiceBytes
    : m.kind === 'video' ? LIMITS.videoBytes
    : LIMITS.fileBytes;

export async function destroyAsset(m: DocumentData): Promise<void> {
  try {
    const { sdk } = cloudinaryClient();
    await sdk.uploader.destroy(m.publicId, { resource_type: m.resourceType, type: m.deliveryType, invalidate: true });
  } catch {
    console.error('[media] asset removal failed');
  }
}

/** Confirms what was actually uploaded; the client's claims about size are not trusted. */
export async function completeUpload(uid: string, mediaId: string) {
  const ref = media().doc(mediaId);
  const record = (await ref.get()).data();
  if (!record || record.ownerId !== uid) throw notFound('Upload not found.');

  // Set aside by the owner's clean-up tool; completing it again must not bring it back.
  if (record.status === 'retiring') throw notFound('Upload not found.');

  if (record.status !== 'ready') {
    const { sdk } = cloudinaryClient();
    let asset;
    try {
      asset = await sdk.api.resource(record.publicId, { resource_type: record.resourceType, type: record.deliveryType });
    } catch {
      throw new ApiError(409, 'The upload did not finish. Try again.', 'upload_missing');
    }
    if (asset.bytes > maxBytes(record)) {
      await destroyAsset(record);
      await ref.delete();
      throw new ApiError(413, 'That file is too large.');
    }
    Object.assign(record, {
      status: 'ready',
      bytes: asset.bytes,
      format: asset.format ?? '',
      width: asset.width ?? null,
      height: asset.height ?? null,
      url: record.deliveryType === 'upload' ? asset.secure_url : null,
    });
    // Checking the file takes a while, and the record may have been set aside meanwhile.
    await adminDb().runTransaction(async (tx) => {
      const latest = (await tx.get(ref)).data();
      if (!latest || latest.status === 'retiring') throw notFound('Upload not found.');
      tx.update(ref, {
        status: record.status, bytes: record.bytes, format: record.format,
        width: record.width, height: record.height, url: record.url,
      });
    });
  }

  return {
    attachment: {
      mediaId, name: record.name as string, mime: record.mime as string, size: record.bytes as number,
      width: record.width as number | null, height: record.height as number | null,
    },
  };
}

/** An attachment the caller may open: it must be ready and the caller must still be a member. */
async function readableAttachment(uid: string, mediaId: string): Promise<DocumentData> {
  const record = (await media().doc(mediaId).get()).data();
  if (!record || record.status !== 'ready' || record.purpose !== 'attachment') throw notFound();
  const conversation = await adminDb().collection('conversations').doc(record.conversationId).get();
  // Same response for "missing" and "not yours", so IDs cannot be probed.
  if (!conversation.data()?.memberIds.includes(uid)) throw notFound();
  return record;
}

const THUMBNAIL_EDGE = 256;
const THUMBNAIL_MAX_BYTES = 256 * 1024;

/**
 * A small picture for lists of photos. It is fetched here with a signed link that
 * never leaves the server, and sent on only after the same membership check as any
 * other file, so a thumbnail is never reachable through a long-lived link.
 */
export async function thumbnailMedia(uid: string, mediaId: string): Promise<Response> {
  const record = await readableAttachment(uid, mediaId);
  if (record.kind !== 'image' && record.kind !== 'video') throw notFound();
  const { sdk } = cloudinaryClient();
  const video = record.kind === 'video';
  const crop = { width: THUMBNAIL_EDGE, height: THUMBNAIL_EDGE, crop: 'fill', gravity: 'auto', quality: 'auto' };
  const source = sdk.url(record.publicId as string, {
    resource_type: video ? 'video' : 'image',
    type: record.deliveryType,
    sign_url: true,
    secure: true,
    format: 'jpg',
    // A video's preview is its opening frame.
    transformation: [video ? { ...crop, start_offset: '0' } : crop],
  });
  let upstream: Response;
  try {
    upstream = await fetch(source, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ApiError(502, 'The preview could not be loaded.', 'preview_unavailable');
  }
  const bytes = upstream.ok ? await upstream.arrayBuffer() : null;
  if (!bytes || bytes.byteLength > THUMBNAIL_MAX_BYTES) {
    throw new ApiError(502, 'The preview could not be loaded.', 'preview_unavailable');
  }
  return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' } });
}

/** Returns a short-lived download URL after checking the caller is still a member. */
export async function accessMedia(uid: string, mediaId: string, download: boolean) {
  const record = await readableAttachment(uid, mediaId);

  const { sdk } = cloudinaryClient();
  const expiresAt = Math.floor(Date.now() / 1000) + DOWNLOAD_TTL_SECONDS;
  const url = sdk.utils.private_download_url(record.publicId, record.format ?? '', {
    resource_type: record.resourceType,
    type: record.deliveryType,
    expires_at: expiresAt,
    attachment: download,
  });
  return { url, expiresAt: expiresAt * 1000 };
}

/** Drops one conversation's reference; the file is destroyed once nothing else uses it. */
export async function releaseMedia(mediaId: string): Promise<void> {
  const ref = media().doc(mediaId);
  const record = (await ref.get()).data();
  if (!record) return;
  await ref.delete();
  const others = await media().where('publicId', '==', record.publicId).limit(1).get();
  if (others.empty) await destroyAsset(record);
}

/**
 * Called when a whole conversation is being deleted, so its files do not outlive it.
 * Only records that belong to that conversation are touched, and a file that another
 * conversation still uses (a forwarded copy) is kept.
 */
export async function releaseConversationMedia(cid: string): Promise<void> {
  for (let round = 0; round < 40; round += 1) {
    const batch = await media().where('conversationId', '==', cid).limit(50).get();
    if (batch.empty) return;
    for (const doc of batch.docs) await releaseMedia(doc.id);
    if (batch.size < 50) return;
  }
}

/** Resolves a completed avatar upload to its public URL. */
export async function avatarUrlFor(uid: string, mediaId: string, purpose: 'avatar' | 'groupAvatar', cid?: string) {
  const record = (await media().doc(mediaId).get()).data();
  if (
    !record || record.ownerId !== uid || record.status !== 'ready' || record.purpose !== purpose ||
    (cid && record.conversationId !== cid)
  ) {
    throw new ApiError(400, 'That image upload is not available.', 'invalid');
  }
  return record.url as string;
}
