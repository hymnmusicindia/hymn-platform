export type CareerEvent = { id: string; title: string; at: string; allDay: boolean; kind: 'release' | 'project' | 'review'; status: string; href: string };
export type CareerAction = { id: string; title: string; reason: string; href: string; urgency: 'attention' | 'continue' | 'optional'; dueAt?: string };
export type CareerRecord = { id: string; title: string; detail: string; href: string; kind: string };
export type PersonalWorkspace = { events: CareerEvent[]; actions: CareerAction[]; records: CareerRecord[]; incomplete: string[]; range: { from: string; to: string }; limited: boolean };

export function dayKey(value: string, allDay = false, timezone = 'Asia/Kolkata') {
  if (allDay) return value.slice(0, 10);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone }).formatToParts(date);
  return ['year','month','day'].map(key => parts.find(part => part.type === key)?.value).join('-');
}
export function calendarDays(anchor: string, view: 'month' | 'week') {
  const value = new Date(anchor + 'T12:00:00Z');
  if (view === 'month') value.setUTCDate(1);
  value.setUTCDate(value.getUTCDate() - (value.getUTCDay() + 6) % 7);
  return Array.from({ length: view === 'month' ? 42 : 7 }, (_, index) => { const date = new Date(value); date.setUTCDate(date.getUTCDate() + index); return date.toISOString().slice(0, 10); });
}
export function sortCareerActions(actions: CareerAction[], now = Date.now()) {
  const weight = (value: CareerAction) => (value.dueAt && Date.parse(value.dueAt) < now ? 0 : value.urgency === 'attention' ? 1 : value.urgency === 'continue' ? 2 : 3);
  return [...actions].sort((a,b) => weight(a)-weight(b) || (Date.parse(a.dueAt || '') || Infinity) - (Date.parse(b.dueAt || '') || Infinity) || a.id.localeCompare(b.id));
}
