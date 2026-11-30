import type { Notification } from './types';
/** Derive categories from existing structured events and record destinations. */
export function notificationCategory(row: Pick<Notification,'type'|'href'>) {
  const path = row.href || '';
  if (/playlist/.test(path)) return 'Playlist reviews';
  if (/studio\/orders|studio\?view=projects/.test(path)) return 'Projects';
  if (/support/.test(path)) return 'Support';
  if (row.type === 'account') return 'Account & security';
  if (row.type === 'release') return 'Releases';
  if (row.type === 'payout' || row.type === 'order') return 'Financial updates';
  if (row.type === 'beat') return 'Beatstore';
  return 'Platform updates';
}
export function safeNotificationHref(value?: string|null) {
  return !!value && value.startsWith('/') && !value.startsWith('//') && !/[\\\u0000-\u001f]/.test(value);
}
