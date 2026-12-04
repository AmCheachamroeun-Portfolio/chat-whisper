'use client';

import { validateUpload } from '@/lib/validation/schemas';
import { api, ClientError } from '@/services/api';
import type { Attachment } from '@/types/models';

export interface UploadRequest {
  file: Blob;
  name: string;
  purpose: 'attachment' | 'avatar' | 'groupAvatar';
  kind: 'image' | 'video' | 'file' | 'voice';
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
