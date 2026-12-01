import 'server-only';
import { prisma } from '@/lib/prisma';
import { blackFridayCampaignEmail, type RegisteredUserCampaign } from '@/lib/registered-user-campaign';
import { sendTransactionalEmail } from '@/lib/email/send-transactional-email';

export async function deliverRegisteredUserCampaign(campaign: { id: number; cursorId: number; subject: string; text: string; ctaUrl: string | null }, audience: RegisteredUserCampaign) {
  const users = await prisma.user.findMany({ where: { id: { in: audience.userIds, gt: campaign.cursorId } }, orderBy: { id: 'asc' }, take: 50, select: { id: true, email: true, status: true, role: true } });
  const deadline = Date.now() + 40000; let cursor = campaign.cursorId, processed = 0, skipped = 0;
  for (const user of users) {
    if (Date.now() >= deadline) break;
    const [optedOut, suppressed] = await Promise.all([
      prisma.newsletterSubscriber.findFirst({ where: { email: { equals: user.email, mode: 'insensitive' }, OR: [{ status: { not: 'subscribed' } }, { unsubscribedAt: { not: null } }] }, select: { id: true } }),
      prisma.teamOutreachSuppression.findUnique({ where: { email: user.email.toLowerCase() }, select: { email: true } })
    ]);
    if (user.status !== 'ACTIVE' || user.role === 'ADMIN' || optedOut || suppressed) { cursor = user.id; skipped++; continue; }
    const eventKey = `newsletter:${campaign.id}:user:${user.id}`;
    const prior = await prisma.emailLog.findUnique({ where: { eventKey }, select: { status: true } });
    if (prior?.status === 'queued') return Response.json({ campaignId: campaign.id, error: 'An interrupted email needs delivery review before continuing.' }, { status: 409 });
    const content = blackFridayCampaignEmail({ userId: user.id, subject: campaign.subject, message: campaign.text, ctaUrl: campaign.ctaUrl || 'https://hymnmusic.fun/first-release' });
    await sendTransactionalEmail({ to: user.email, ...content, subject: campaign.subject, template: 'newsletter_campaign', eventKey, userId: user.id, entityType: 'newsletter_campaign', entityId: campaign.id, timeoutMs: Math.max(1000, Math.min(8000, deadline - Date.now())) });
    cursor = user.id; processed++;
  }
  const prefix = `newsletter:${campaign.id}:user:`;
  const [remaining, sentCount, failedCount] = await Promise.all([
    prisma.user.count({ where: { id: { in: audience.userIds, gt: cursor } } }),
    prisma.emailLog.count({ where: { eventKey: { startsWith: prefix }, status: 'sent' } }),
    prisma.emailLog.count({ where: { eventKey: { startsWith: prefix }, status: { in: ['failed', 'skipped'] } } })
  ]);
  const status = remaining ? 'sending' : failedCount ? sentCount ? 'partial' : 'failed' : 'sent';
  await prisma.newsletterCampaign.update({ where: { id: campaign.id }, data: { cursorId: cursor, sentCount, failedCount, status, ...(!remaining && sentCount ? { sentAt: new Date() } : {}) } });
  return Response.json({ campaignId: campaign.id, status, processed, skipped, remaining, totalSent: sentCount, totalFailed: failedCount });
}
