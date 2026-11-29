'use client';

import { Download, FileText, ImageOff, X, Image as ImageIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useSession } from '@/features/auth/session';
import { toastError } from '@/stores/toast';
import type { Attachment, MessageType } from '@/types/models';
import { formatBytes } from '@/utils/format';
import { getMediaUrl, useMediaUrl } from './media-url';
import { VoicePlayer } from './voice-player';

export async function downloadAttachment(attachment: Attachment) {
  try {
    const link = document.createElement('a');
    link.href = await getMediaUrl(attachment.mediaId, true);
    link.rel = 'noopener';
    link.download = attachment.name;
    link.click();
  } catch (e) { toastError(e, "Couldn't download that file."); }
}

export function ImageViewer({ attachment, onClose }: { attachment: Attachment; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { url, failed } = useMediaUrl(attachment.mediaId);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={attachment.name} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#0d0b0a] p-0 text-[#f1ede7]">
      <div className="flex h-full flex-col pt-safe pb-safe">
        <div className="flex items-center gap-2 px-3 py-2">
          <p className="min-w-0 flex-1 truncate text-[14px]">{attachment.name}</p>
          <IconButton label="Download" className="!text-inherit hover:!bg-white/10" onClick={() => void downloadAttachment(attachment)}><Download className="size-5" /></IconButton>
          <IconButton label="Close" className="!text-inherit hover:!bg-white/10" onClick={onClose}><X className="size-5" /></IconButton>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
            <img src={url} alt={attachment.name} className="max-h-full max-w-full object-contain" />
          ) : failed ? <p role="alert">This image isn’t available.</p> : <Spinner size={24} label="Loading image" />}
        </div>
      </div>
    </dialog>
  );
}

export function ImageAttachment({ attachment, className, onOpen }: { attachment: Attachment; className?: string; onOpen: () => void }) {
  const autoLoad = useSession((s) => s.preferences.autoLoadImages);
  const [requested, setRequested] = useState(false);
  const [visible, setVisible] = useState(false);
  const holder = useRef<HTMLButtonElement>(null);
  const enabled = (autoLoad || requested) && visible;
  const { url, failed, reload } = useMediaUrl(attachment.mediaId, enabled);

  // Request a link only when the image scrolls near the viewport.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: '300px' });
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, []);

  const ratio = attachment.width && attachment.height ? attachment.width / attachment.height : 4 / 3;
  return (
    <button ref={holder} type="button" aria-label={url ? `Open ${attachment.name}` : failed ? 'Retry loading image' : `Load ${attachment.name}`}
      onClick={() => (failed ? reload() : url ? onOpen() : setRequested(true))}
      className={className ?? 'relative block w-72 max-w-full overflow-hidden rounded-[9px] bg-raised'}
      style={className ? undefined : { aspectRatio: Math.min(2.2, Math.max(0.7, ratio)) }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
        <img src={url} alt={attachment.name} loading="lazy" decoding="async" onError={reload} className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[12.5px] text-faint">
          {failed ? <><ImageOff className="size-5" />Tap to retry</> : enabled ? <Spinner /> : <><ImageIcon className="size-5" />{formatBytes(attachment.size)}</>}
        </span>
      )}
    </button>
  );
}

export function FileAttachment({ attachment }: { attachment: Attachment }) {
  return (
    <button type="button" onClick={() => void downloadAttachment(attachment)} className="flex w-64 max-w-full items-center gap-3 rounded-[9px] bg-canvas/70 p-2.5 text-left hover:bg-canvas">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-accent-text"><FileText className="size-5" strokeWidth={1.7} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{attachment.name}</span>
        <span className="block text-[12px] text-faint">{formatBytes(attachment.size)}</span>
      </span>
      <Download className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </button>
  );
}

export function MessageMedia({ type, attachment, onOpenImage }: { type: MessageType; attachment: Attachment; onOpenImage: (a: Attachment) => void }) {
  if (type === 'image') return <ImageAttachment attachment={attachment} onOpen={() => onOpenImage(attachment)} />;
  if (type === 'voice') {
    return <VoicePlayer seed={attachment.mediaId} duration={attachment.duration ?? 0} resolveSrc={() => getMediaUrl(attachment.mediaId)} />;
  }
  return <FileAttachment attachment={attachment} />;
}
