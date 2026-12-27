import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.join(dir, '..', 'public', 'icons');

const jobs = [
  { src: 'icon.svg', out: 'icon-192.png', size: 192 },
  { src: 'icon.svg', out: 'icon-512.png', size: 512 },
  { src: 'icon-maskable.svg', out: 'maskable-512.png', size: 512 },
];

for (const job of jobs) {
  const svg = readFileSync(path.join(iconsDir, job.src));
  await sharp(svg, { density: 384 })
    .resize(job.size, job.size)
    .png()
    .toFile(path.join(iconsDir, job.out));
  console.log(`generated ${job.out}`);
}
