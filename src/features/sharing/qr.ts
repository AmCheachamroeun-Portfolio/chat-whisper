import { encode } from 'uqr';

/** The dark squares of a QR code with its quiet margin, drawn in this browser; nothing is sent anywhere. */
export function qrModules(value: string): { size: number; dark: Array<[number, number]> } {
  const { size, data } = encode(value, { ecc: 'M', border: 4 });
  const dark: Array<[number, number]> = [];
  data.forEach((row, y) => row.forEach((on, x) => { if (on) dark.push([x, y]); }));
  return { size, dark };
}

const PIXELS_PER_MODULE = 12;

export async function qrImage(value: string): Promise<Blob> {
  const { size, dark } = qrModules(value);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size * PIXELS_PER_MODULE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Drawing is unavailable.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  for (const [x, y] of dark) context.fillRect(x * PIXELS_PER_MODULE, y * PIXELS_PER_MODULE, PIXELS_PER_MODULE, PIXELS_PER_MODULE);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png'));
}
