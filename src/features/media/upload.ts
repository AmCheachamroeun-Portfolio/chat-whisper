'use client';

import { LIMITS } from '@/lib/constants';
import { validateUpload } from '@/lib/validation/schemas';
import { api, ClientError } from '@/services/api';
import type { Attachment } from '@/types/models';

export interface UploadRequest {
  file: Blob;
  name: string;
  purpose: 'attachment' | 'avatar' | 'groupAvatar';
  kind: 'image' | 'file' | 'voice';
  conversationId?: string;
  duration?: number;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

interface Signed {
  mediaId: string;
  uploadUrl: string;
  fields: Record<string, string | number>;
}

/** Re-encodes photos to WebP at a bounded size, which also strips camera metadata. GIFs are left intact. */
export async function compressImage(file: File, maxEdge: number = LIMITS.imageMaxEdge): Promise<{ blob: Blob; name: string }> {
  const original = { blob: file as Blob, name: file.name };
  if (file.type === 'image/gif') return original;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.84));
    if (!blob || blob.type !== 'image/webp') return original;
    return { blob, name: `${file.name.replace(/\.[^.]+$/, '')}.webp` };
  } catch {
    return original;
  }
}

function send(signed: Signed, request: UploadRequest): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    for (const [key, value] of Object.entries(signed.fields)) form.append(key, String(value));
    form.append('file', request.file, request.name);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) request.onProgress?.(e.loaded / e.total); };
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new ClientError('The upload was rejected. Try again.')));
    xhr.onerror = () => reject(new ClientError('Upload failed. Check your connection and retry.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    request.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.open('POST', signed.uploadUrl);
    xhr.send(form);
  });
}

export async function uploadMedia(request: UploadRequest): Promise<Attachment> {
  const meta = { purpose: request.purpose, kind: request.kind, name: request.name.slice(-160), mime: request.file.type, size: request.file.size };
  const problem = validateUpload(meta);
  if (problem) throw new ClientError(problem);
  const signed = await api<Signed>('/api/media/sign', {
    body: { ...meta, conversationId: request.conversationId }, signal: request.signal,
  });
  await send(signed, request);
  const { attachment } = await api<{ attachment: Omit<Attachment, 'duration'> }>('/api/media/complete', {
    body: { mediaId: signed.mediaId }, signal: request.signal,
  });
  return { ...attachment, duration: request.duration ?? null };
}
