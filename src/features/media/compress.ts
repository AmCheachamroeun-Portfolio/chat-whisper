import { LIMITS } from '@/lib/constants';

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
