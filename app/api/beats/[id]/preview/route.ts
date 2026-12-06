import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { openBeatPreview } from '@/lib/beat-preview';
import { audioFileResponse } from '@/lib/audio-file-response';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = Number((await context.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return new Response(null, { status: 404 });
  const beat = await prisma.beat.findFirst({
    where: { id, enabled: true, status: { in: ['PUBLISHED', 'EXCLUSIVE_RESERVED'] }, user: { status: 'ACTIVE' } },
    include: { preview: true, deliverableAsset: true }
  });
  if (!beat) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  try {
    const source = await openBeatPreview(beat);
    if (!source) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    return await audioFileResponse(request, source.file, {
      mimeType: source.mimeType, cacheControl: 'private, no-cache',
      etag: `"${createHash('sha256').update(source.identity).digest('hex')}"`,
      maxRangeBytes: /^bytes=0-/.test(request.headers.get('range') || '') ? 64 * 1024 : 1024 * 1024
    });
  } catch (error) {
    console.warn('Beat preview preparation needs retry', { beatId: id, reason: error instanceof Error ? error.name : 'unknown' });
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '3' } });
  }
}

export async function HEAD(request: Request, context: { params: Promise<{ id: string }> }) { return GET(request, context); }
