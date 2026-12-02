'use client';

import { useRef, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { IMAGE_MIME_TYPES } from '@/lib/constants';
import { toastError } from '@/stores/toast';
import { compressImage } from './compress';
import { uploadMedia } from './upload';

export function AvatarUpload({ name, seed, src, purpose, conversationId, onChange }: {
  name: string;
  seed: string;
  src: string | null;
  purpose: 'avatar' | 'groupAvatar';
  conversationId?: string;
  onChange: (mediaId: string | null) => Promise<unknown>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    setProgress(0);
    try { await work(); } catch (e) { toastError(e); }
    finally { setProgress(null); }
  };

  return (
    <div className="flex items-center gap-4">
      <Avatar name={name} seed={seed} src={src} size={72} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" loading={progress !== null} onClick={() => input.current?.click()}>
          {progress !== null && progress > 0 ? `${Math.round(progress * 100)}%` : src ? 'Change photo' : 'Add photo'}
        </Button>
        {src && progress === null && <Button variant="ghost" size="sm" onClick={() => void run(() => onChange(null))}>Remove</Button>}
      </div>
      <input ref={input} type="file" hidden accept={IMAGE_MIME_TYPES.join(',')} onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        void run(async () => {
          const { blob, name: fileName } = await compressImage(file, 512);
          const { mediaId } = await uploadMedia({ file: blob, name: fileName, purpose, kind: 'image', conversationId, onProgress: setProgress });
          await onChange(mediaId);
        });
      }} />
    </div>
  );
}
