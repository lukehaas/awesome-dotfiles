// The home screen icon for iOS, which ignores SVG favicons: the favicon as a
// 180px PNG. iOS rounds the corners itself, so the transparent ones are filled.
import { readFile } from 'node:fs/promises';
import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { PALETTE } from '../lib/palette.ts';

const SIZE = 180;
const FAVICON_SIZE = 32;

export const GET: APIRoute = async () => {
  const svg = await readFile('public/favicon.svg');
  const png = await sharp(svg, { density: (72 * SIZE) / FAVICON_SIZE })
    .resize(SIZE, SIZE)
    .flatten({ background: PALETTE.base })
    .png()
    .toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
