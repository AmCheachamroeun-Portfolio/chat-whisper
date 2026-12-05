'use client';

import { Copy, Download, Share2 } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { toast, toastError } from '@/stores/toast';
import { copyText } from '@/utils/clipboard';
import { qrImage, qrModules } from './qr';

/** A link as a QR code, with the ways to pass it on that this browser offers. */
export function QrShare({ link, label, fileName }: { link: string; label: string; fileName: string }) {
  const { size, path } = useMemo(() => {
    const code = qrModules(link);
    return { size: code.size, path: code.dark.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('') };
  }, [link]);

  const copy = () => copyText(link).then((ok) => (ok ? toast('Link copied') : toastError(null, "Couldn't copy the link.")));

  const download = async () => {
    try {
      const url = URL.createObjectURL(await qrImage(link));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { toastError(e, "Couldn't save the picture."); }
  };

  return (
    <div className="space-y-3">
      {/* Black on white in both themes: scanners rely on that contrast. */}
      <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto block w-full max-w-56 rounded-[18px] bg-white">
        <path d={path} fill="#000" />
      </svg>
      <div className="flex flex-wrap justify-center gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => void copy()}><Copy className="size-4" aria-hidden="true" />Copy link</Button>
        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <Button size="sm" variant="secondary" onClick={() => void navigator.share({ url: link }).catch(() => {})}><Share2 className="size-4" aria-hidden="true" />Share</Button>
        )}
        <Button size="sm" variant="secondary" onClick={() => void download()}><Download className="size-4" aria-hidden="true" />Save picture</Button>
      </div>
    </div>
  );
}
