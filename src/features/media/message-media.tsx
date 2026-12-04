'use client';

import { ChevronLeft, ChevronRight, CornerUpRight, Download, FileText, ImageOff, X, Image as ImageIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toastError } from '@/stores/toast';
import type { Attachment, MessageType } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatBytes } from '@/utils/format';
import { useMediaSource, useMediaUrl } from './media-context';
import { VideoAttachment } from './video-attachment';
import { VoicePlayer } from './voice-player';

export function useDownload() {
  const { url } = useMediaSource();
  return useCallback(async (attachment: Attachment) => {
    try {
      const link = document.createElement('a');
      link.href = await url(attachment.mediaId, true);
      link.rel = 'noopener';
      link.download = attachment.name;
      link.click();
    } catch (e) { toastError(e, "Couldn't download that file."); }
  }, [url]);
}

/** Full-screen viewer. With several photos, arrows (or the arrow keys) move between them. */
export function ImageViewer({ items, startId, onClose, onShow }: {
  items: Attachment[]; startId: string; onClose: () => void;
  /** Offers to go to the message the photo came from. */
  onShow?: (mediaId: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(startId);
  const index = Math.max(0, items.findIndex((a) => a.mediaId === id));
  const attachment = items[index];
  const download = useDownload();
  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => returnTo?.focus({ preventScroll: true });
  }, []);
  if (!attachment) return null;
  const step = (by: number) => {
    const next = items[index + by];
    if (next) setId(next.mediaId);
  };
  const control = 'glass !text-[#eef2fa] hover:!bg-white/15 [--glass:rgb(40_48_66/0.55)] [--glass-line:rgb(255_255_255/0.12)] [--glass-edge:rgb(255_255_255/0.08)]';

  return (
    <dialog ref={ref} aria-label={attachment.name} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-[#080b12] p-0 text-[#eef2fa]">
      <div className="relative flex h-full flex-col pt-safe pb-safe">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium">{attachment.name}</p>
            {items.length > 1 && <p aria-live="polite" className="text-[12.5px] text-white/65">{index + 1} of {items.length}</p>}
          </div>
          {onShow && <IconButton label="Show in chat" className={control} onClick={() => onShow(attachment.mediaId)}><CornerUpRight className="size-5" /></IconButton>}
          <IconButton label="Download" className={control} onClick={() => void download(attachment)}><Download className="size-5" /></IconButton>
          <IconButton label="Close" className={control} onClick={onClose}><X className="size-5" /></IconButton>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center p-3" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <ViewerImage key={attachment.mediaId} attachment={attachment} />
        </div>
        {index > 0 && <IconButton label="Previous photo" className={cn(control, 'absolute top-1/2 left-3 -translate-y-1/2 !size-11')} onClick={() => step(-1)}><ChevronLeft className="size-6" /></IconButton>}
        {index < items.length - 1 && <IconButton label="Next photo" className={cn(control, 'absolute top-1/2 right-3 -translate-y-1/2 !size-11')} onClick={() => step(1)}><ChevronRight className="size-6" /></IconButton>}
      </div>
    </dialog>
  );
}

function ViewerImage({ attachment }: { attachment: Attachment }) {
  const { url, failed } = useMediaUrl(attachment.mediaId);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable
    return <img src={url} alt={attachment.name} className="max-h-full max-w-full rounded-[10px] object-contain" />;
  }
  return failed ? <p role="alert">This image isn’t available.</p> : <Spinner size={24} label="Loading image" />;
}

export function ImageAttachment({ attachment, className, onOpen, preview }: {
  attachment: Attachment; className?: string; onOpen: () => void;
  /** Load a small preview instead of the full picture, for grids. */
  preview?: boolean;
}) {
  const { autoLoadImages } = useMediaSource();
  const [requested, setRequested] = useState(false);
  const [visible, setVisible] = useState(false);
  const holder = useRef<HTMLButtonElement>(null);
  const enabled = (autoLoadImages || requested) && visible;
  const { url, failed, reload } = useMediaUrl(attachment.mediaId, enabled, preview);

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
      className={className ?? 'relative block w-80 max-w-full overflow-hidden rounded-[15px] bg-raised'}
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
  const download = useDownload();
  const extension = attachment.name.includes('.') ? attachment.name.split('.').pop()!.slice(0, 4).toUpperCase() : '';
  return (
    <button type="button" onClick={() => void download(attachment)} className="flex w-68 max-w-full items-center gap-3 rounded-[14px] bg-canvas/75 p-2.5 text-left transition-colors hover:bg-canvas">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-accent-text"><FileText className="size-5" strokeWidth={1.7} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium">{attachment.name}</span>
        <span className="block text-[12px] text-muted">{formatBytes(attachment.size)}{extension && `, ${extension}`}</span>
      </span>
      <Download className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </button>
  );
}

export function MessageMedia({ type, attachment, onOpenImage }: { type: MessageType; attachment: Attachment; onOpenImage: (a: Attachment) => void }) {
  const { url } = useMediaSource();
  if (type === 'image') return <ImageAttachment attachment={attachment} onOpen={() => onOpenImage(attachment)} />;
  if (type === 'video') return <VideoAttachment attachment={attachment} />;
  if (type === 'voice') {
    return <VoicePlayer seed={attachment.mediaId} duration={attachment.duration ?? 0} mime={attachment.mime} resolveSrc={() => url(attachment.mediaId)} />;
  }
  return <FileAttachment attachment={attachment} />;
}
