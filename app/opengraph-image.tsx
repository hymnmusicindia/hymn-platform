import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sharePreviewImage } from '@/lib/share-previews';

export const alt = 'HYMN Music — music distribution, beats and artist services, with a preview of the HYMN homepage.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
  const card = await readFile(join(process.cwd(), 'public', sharePreviewImage('/')));
  return new ImageResponse(
    <img src={`data:image/jpeg;base64,${card.toString('base64')}`} alt="" width={1200} height={630}/>,
    size
  );
}
