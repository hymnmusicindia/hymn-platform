import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from './prisma';
import { managedStorageRoot } from './hostinger-storage';
import { openBeatPreview } from './beat-preview';
import type { Prisma } from '@prisma/client';

export async function prepareBeatPreview(beatId: number) {
  const beat = await prisma.beat.findUnique({ where: { id: beatId }, include: { preview: true, deliverableAsset: true } });
  if (!beat) return false;
  const source = await openBeatPreview(beat);
  if (!source) return false;
  await source.file.close();
  return source.mimeType === 'audio/mpeg';
}

/** Small, rotating hourly sweep repairs missing/corrupt derived files without modifying masters. */
export async function repairBeatPreviews() {
  const directory = path.join(managedStorageRoot(), 'Audio Previews');
  const cursorFile = path.join(directory, 'maintenance.json');
  const cursor = await fs.readFile(cursorFile, 'utf8').then(value => JSON.parse(value)).catch(() => null);
  const after = Number.isSafeInteger(cursor?.after) && cursor.after > 0 ? cursor.after : 0;
  const where: Prisma.BeatWhereInput = { enabled: true, status: { in: ['PUBLISHED', 'EXCLUSIVE_RESERVED'] }, user: { status: 'ACTIVE' } };
  let beats = await prisma.beat.findMany({ where: { ...where, id: { gt: after } }, select: { id: true }, orderBy: { id: 'asc' }, take: 1 });
  if (!beats.length && after) beats = await prisma.beat.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: 1 });
  const failed: number[] = [];
  let ready = 0;
  for (const beat of beats) {
    try { if (await prepareBeatPreview(beat.id)) ready++; else failed.push(beat.id); }
    catch { failed.push(beat.id); }
  }
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(cursorFile, JSON.stringify({ after: beats.at(-1)?.id ?? 0 }));
  return { checked: beats.length, ready, failed };
}
