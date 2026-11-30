import { requireUser } from '@/lib/access';
import { isSameAppOrigin } from '@/lib/request-origin';
import { readJsonBody, RequestBodyError } from '@/lib/request-body';
import { consumeRateLimit } from '@/lib/rate-limit';
import { personalWorkspacePreferences, WorkspacePreferenceError } from '@/lib/workspace-preferences';
import { ZodError } from 'zod';

const headers = { 'Cache-Control': 'private, no-store' };
async function handle(request: Request, params: Promise<{ namespace: string }>) {
  const auth = await requireUser();
  if ('error' in auth) { auth.error.headers.set('Cache-Control', headers['Cache-Control']); return auth.error; }
  try {
    let input: unknown;
    if (request.method === 'PUT') {
      if (!isSameAppOrigin(request)) return Response.json({ error: 'Same-origin request required.' }, { status: 403, headers });
      if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'Use JSON.' }, { status: 415, headers });
      const rate = await consumeRateLimit({ scope: 'workspace-preferences', identity: String(auth.user.id), limit: 90, windowSeconds: 3600 });
      if (!rate.allowed) return Response.json({ error: 'Please wait before saving another view.' }, { status: 429, headers });
      input = await readJsonBody(request, 81920);
    }
    return Response.json(await personalWorkspacePreferences(auth.user.id, (await params).namespace, input), { headers });
  } catch (error) {
    return Response.json({ error: error instanceof WorkspacePreferenceError || error instanceof RequestBodyError ? error.message : error instanceof ZodError ? 'Check the saved-view fields.' : 'Saved views are temporarily unavailable. Your current view is unchanged.' }, { status: error instanceof WorkspacePreferenceError || error instanceof RequestBodyError ? error.status : error instanceof ZodError || error instanceof SyntaxError ? 400 : 503, headers });
  }
}
export function GET(request: Request, { params }: { params: Promise<{ namespace: string }> }) { return handle(request, params); }
export function PUT(request: Request, { params }: { params: Promise<{ namespace: string }> }) { return handle(request, params); }
