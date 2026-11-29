/**
 * Rebuilds the PNG and ICO icons from the vector mark in src/app/icon.svg.
 * Run `npm run icons` after changing the logo.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const source = await readFile('src/app/icon.svg', 'utf8');
// Full-bleed square for platforms that apply their own mask.
const square = source.replace('rx="17"', 'rx="0"');
const maskable = square.replace('<g>', '<g transform="translate(6.4 6.4) scale(0.8)">');
const png = (svg, size) => sharp(Buffer.from(svg), { density: 72 * (size / 64) }).resize(size, size).png().toBuffer();

/** An ICO file is a small directory followed by the PNG images. */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + i * 16;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

await mkdir('public/icons', { recursive: true });
await writeFile('public/icons/icon-192.png', await png(source, 192));
await writeFile('public/icons/icon-512.png', await png(source, 512));
await writeFile('public/icons/icon-maskable-512.png', await png(maskable, 512));
await writeFile('src/app/apple-icon.png', await png(square, 180));
await writeFile('src/app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(source, size) })))));
console.log('Icons written.');
