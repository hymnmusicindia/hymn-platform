import { NextRequest, NextResponse } from 'next/server';
import { beatVisitor } from '@/lib/beat-engagement';
import { replayTarget, readReplayBins, writeReplayBins } from '@/lib/beat-replays';
import { validReplayBatch } from '@/lib/beat-replay-policy';
import { readJsonBody, RequestBodyError } from '@/lib/request-body';
import { isSameAppOrigin } from '@/lib/request-origin';
import { consumeRateLimit, requestIdentity } from '@/lib/rate-limit';
export const runtime = 'nodejs';
type Context = { params: Promise<{ id: string }> };
const headers = { 'Cache-Control': 'private, no-store' };
async function target(request: NextRequest, context: Context) {
  const id = Number((await context.params).id), source = request.nextUrl.searchParams.get('source');
  if (!Number.isSafeInteger(id) || id <= 0 || !['preview', 'master'].includes(source ?? '')) return null;
  return replayTarget(id, source!);
}
export async function GET(request: NextRequest, context: Context) {
  try {
    const selected = await target(request, context);
    if (!selected) return NextResponse.json({ error: 'Replay highlights unavailable.' }, { status: 404, headers });
    const visitor = beatVisitor(request.cookies.get('hymn-beat-visitor')?.value);
    const response = NextResponse.json({ bins: await readReplayBins(selected.key), revision: selected.revision }, { headers });
    if (visitor.fresh) response.cookies.set('hymn-beat-visitor', visitor.cookie, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 31536000 });
    return response;
  } catch { return NextResponse.json({ error: 'Replay highlights unavailable.' }, { status: 503, headers }); }
}
export async function POST(request: NextRequest, context: Context) {
  if (!isSameAppOrigin(request)) return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403, headers });
  try {
    const input = await readJsonBody(request, 12000);
    if (!validReplayBatch(input)) return NextResponse.json({ error: 'Invalid listening report.' }, { status: 400, headers });
    const selected = await target(request, context);
    if (!selected) return NextResponse.json({ error: 'Beat unavailable.' }, { status: 404, headers });
    if ((input as unknown as { revision: string }).revision !== selected.revision) return NextResponse.json({ error: 'Preview changed. Reload its highlights.' }, { status: 409, headers });
    // A report must use the signed visitor established by GET; a forged/missing
    // cookie must not manufacture a new identity for every submission.
    const visitor = beatVisitor(request.cookies.get('hymn-beat-visitor')?.value);
    if (visitor.fresh) return NextResponse.json({ error: 'Reload replay highlights first.' }, { status: 409, headers });
    const limit = await consumeRateLimit({ scope: 'beat-replays', identity: requestIdentity(request), limit: 8, windowSeconds: 60 });
    if (!limit.allowed) return NextResponse.json({ error: 'Please retry shortly.' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
    const bins = await writeReplayBins(selected.key, visitor.key, input, selected.duration);
    return NextResponse.json({ bins, revision: selected.revision }, { headers });
  } catch (error) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    if (error instanceof Error && /Invalid preview|move forward|exceeds elapsed/.test(error.message)) return NextResponse.json({ error: error.message }, { status: 400, headers });
    return NextResponse.json({ error: 'Replay report could not be saved.' }, { status: 503, headers });
  }
}
