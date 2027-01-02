import 'server-only';
import { operationsConfigured, operationsPool } from './hostinger-operations';

/** No polling of Neon and no message/recipient copies in the operations queue. */
export async function enqueueSupportAutomation(ticketId: number, version: Date | string) {
  try {
    if (!operationsConfigured() || process.env.SUPPORT_AUTOMATION_ENABLED !== 'true') return;
    const stamp = new Date(version).toISOString(), now = Date.now();
    await (await operationsPool()).execute(`INSERT IGNORE INTO hymn_support_jobs
      (job_key,ticket_id,customer_version,available_at,created_at,updated_at) VALUES (?,?,?,?,?,?)`,
      [`support:${ticketId}:${stamp}`, ticketId, stamp, now + 15000, now, now]);
  } catch { console.error('Support automation enqueue unavailable; the ticket remains in the human support queue.'); }
}
