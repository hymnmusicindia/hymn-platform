import 'server-only';
import jwt from 'jsonwebtoken';
import { getUserSessionSecret } from './env';

/** Measurement attribution only; NEVER use this to authorize account access.
 * No session-table query on every event. Expired/invalid credentials stay anonymous. */
export function measurementIdentity(request: Request): { userId?:number; staff:boolean } {
  const cookies = request.headers.get('cookie') || '';
  if (/(?:^|;\s*)hymn_admin_session=/.test(cookies)) return {staff:true};
  const token = cookies.match(/(?:^|;\s*)hymn_session=([^;]+)/)?.[1];
  if (!token) return {staff:false};
  try {
    const payload = jwt.verify(decodeURIComponent(token), getUserSessionSecret(), { algorithms:['HS256'] });
    if (typeof payload==='string') return {staff:false};
    const subject=(payload as unknown as {sub:unknown}).sub;
    if (!Number.isSafeInteger(subject)) return {staff:false};
    return {userId:typeof subject==='number'?subject:undefined,staff:payload.role!=='customer'};
  } catch { return {staff:false}; }
}
