import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type { Beat, StoredAsset, Upload } from '@prisma/client';
import { managedStorageRoot } from './hostinger-storage';
import { openPrivateAssetAudio } from './private-storage';
import { normalizePublicUploadUrl, resolvePublicUploadPaths } from './storage';
import { encodeBeatPreview } from './beat-preview-encoder';

export type PreviewBeat = Pick<Beat, 'id' | 'userId'> & { preview: Upload | null; deliverableAsset: StoredAsset | null };
const state = globalThis as typeof globalThis & { hymnBeatPreviewJobs?: Map<string, Promise<void>>; hymnBeatPreviewQueue?: Promise<void> };
const jobs = state.hymnBeatPreviewJobs ??= new Map<string, Promise<void>>();
const version = 'mp3-128-v1';

function validMaster(beat: PreviewBeat) {
  const asset = beat.deliverableAsset;
  return asset && !asset.deletedAt && (!asset.retentionUntil || asset.retentionUntil > new Date())
    && asset.ownerUserId === beat.userId && asset.beatId === beat.id && asset.assetType === 'private_beat_deliverable'
    && ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/flac'].includes(asset.mimeType) ? asset : null;
}

async function cachedFile(target: string) {
  const file = await fs.open(target, 'r').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!file) return null;
  const header = Buffer.alloc(2);
  try {
    const manifest = await fs.readFile(`${target}.json`, 'utf8').then(value => JSON.parse(value)).catch(() => null);
    const size = (await file.stat()).size;
    if (size > 512 && manifest?.size === size && (await file.read(header, 0, 2, 0)).bytesRead === 2 && header[0] === 255 && (header[1] & 224) === 224) return file;
    await file.close(); return null;
  } catch (error) { await file.close(); throw error; }
}

/** The caller checks publication/owner state first. No client URL is fetched. */
export async function openBeatPreview(beat: PreviewBeat) {
  const preview = beat.preview;
  const url = normalizePublicUploadUrl(preview?.publicUrl);
  if (preview && preview.userId === beat.userId && preview.mimeType === 'audio/mpeg' && url?.startsWith('/api/public-uploads/')) {
    const relative = url.slice('/api/public-uploads/'.length).split('/').map(decodeURIComponent).join('/');
    for (const candidate of resolvePublicUploadPaths(relative)) {
      const file = await fs.open(candidate, 'r').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
      if (!file) continue;
      try {
        const stat = await file.stat();
        if (stat.isFile() && stat.size === preview.sizeBytes && stat.size > 0) return { file, mimeType: 'audio/mpeg', identity: `upload:${preview.id}:${preview.checksum || stat.mtimeMs}:${stat.size}` };
      } catch (error) { await file.close(); throw error; }
      await file.close();
    }
  }
  const asset = validMaster(beat);
  if (!asset) return null;
  const identity = `${version}:${asset.id}:${asset.checksum}:${asset.byteSize}`;
  if (!['audio/wav', 'audio/x-wav'].includes(asset.mimeType)) return { file: await openPrivateAssetAudio(asset), mimeType: asset.mimeType, identity };
  const key = createHash('sha256').update(identity).digest('hex');
  const directory = path.join(managedStorageRoot(), 'Audio Previews', version);
  const target = path.join(directory, `${key}.mp3`);
  const ready = await cachedFile(target);
  if (ready) return { file: ready, mimeType: 'audio/mpeg', identity };
  let pending = jobs.get(target);
  if (!pending) {
    // One encoder at a time keeps concurrent cold requests from saturating the host.
    pending = (state.hymnBeatPreviewQueue ?? Promise.resolve()).catch(() => undefined).then(async () => {
      const existing = await cachedFile(target);
      if (existing) { await existing.close(); return; }
      await fs.mkdir(directory, { recursive: true });
      const temporary = path.join(directory, `${key}.${randomUUID()}.tmp`);
      const source = await openPrivateAssetAudio(asset);
      let output: Awaited<ReturnType<typeof fs.open>> | undefined;
      try {
        output = await fs.open(temporary, 'wx');
        await encodeBeatPreview(source, output, 25_000);
        const { size } = await output.stat();
        await output.close();
        await fs.writeFile(`${temporary}.json`, JSON.stringify({ size }));
        await fs.rename(temporary, target);
        await fs.rename(`${temporary}.json`, `${target}.json`);
      } finally {
        await source.close(); await output?.close().catch(() => undefined);
        await Promise.all([fs.unlink(temporary).catch(() => undefined), fs.unlink(`${temporary}.json`).catch(() => undefined)]);
      }
    }).finally(() => { jobs.delete(target); });
    jobs.set(target, pending); state.hymnBeatPreviewQueue = pending;
  }
  await pending;
  const file = await cachedFile(target);
  if (!file) throw Error('The prepared preview is unavailable.');
  return { file, mimeType: 'audio/mpeg', identity };
}
