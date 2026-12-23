import 'server-only';
import type { prisma } from '@/lib/prisma';
import type { nextDayPlanWindow } from './nightly-plan-model';

// Retired: compatibility exports prevent older callers from building agendas,
// querying the database, creating outbox rows or sending queued nightly mail.
type Database = typeof prisma;
type Window = NonNullable<ReturnType<typeof nextDayPlanWindow>>;
type Delivery = (input: { from: string; to: string; subject: string; html: string; text: string; replyTo?: string }) => Promise<{ data: { id?: string } | null; error: { message: string } | null }>;
export async function buildNightlyPlan(_userId: number, _window: Window, _db?: Database) { void _userId; void _window; void _db; return null; }
export async function queueNightlyPlans(_now?: Date, _db?: Database) { void _now; void _db; return { queued: 0 }; }
export async function deliverNightlyPlans(_now?: Date, _deliver?: Delivery, _db?: Database) {
  void _now; void _deliver; void _db;
  return { enabled: false, sent: 0, failed: 0, cancelled: 0 };
}
