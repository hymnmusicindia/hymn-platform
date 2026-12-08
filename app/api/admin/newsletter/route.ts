import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdminPermission, requireRecentAdminPermission } from "@/lib/access";
import { getEmailConfig } from "@/lib/email/email-client";
import { sendTransactionalEmail } from "@/lib/email/send-transactional-email";
import { newsletterEmail, PLAIN_TEXT_CAMPAIGN_FORMAT } from "@/lib/newsletter";
import { getPublicAppUrl } from "@/lib/public-app-url";
import { readRegisteredUserCampaign } from "@/lib/registered-user-campaign";
import { deliverRegisteredUserCampaign } from "@/lib/registered-user-campaign-delivery";

const createSchema = z.object({ subject: z.string().trim().min(3).max(180), message: z.string().max(20_000).default(""), format: z.enum(["blank", "designed", "plain_text"]).default("blank"), audience: z.enum(["subscribers", "users"]).default("subscribers"), imageUrl: z.string().url().max(2048).optional(), imageAlt: z.string().trim().max(160).optional(), ctaLabel: z.string().trim().max(80).optional(), ctaUrl: z.string().url().max(2048).optional(), campaignId: z.number().int().positive().optional() }).refine(input => Boolean(input.message.trim() || input.ctaLabel?.trim() && input.ctaUrl), "Add a message or configure a button.").refine(input => Boolean(input.ctaLabel?.trim()) === Boolean(input.ctaUrl), "Add both a button label and a valid button link.").refine(input => (input.format === "designed") || !input.imageUrl, "Blank and plain text emails cannot include images.");
const batchSize = 10;

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(request: Request) {
  const admin = await requireAdminPermission("system.manage");
  if ("error" in admin) return admin.error;
  const mode = new URL(request.url).searchParams.get("format");
  const subscribers = await prisma.newsletterSubscriber.findMany({ where: { status: "subscribed" }, orderBy: { id: "asc" }, select: { email: true, source: true, status: true, consentAt: true } });
  if (mode === "csv") return new NextResponse(`email,source,status,consent_at\n${subscribers.map(row => [row.email, row.source, row.status, row.consentAt.toISOString()].map(value => `"${value.replace(/"/g, '""')}"`).join(",")).join("\n")}\n`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=hymn-newsletter-subscribers.csv", "Cache-Control": "no-store" } });
  if (mode === "text") return new NextResponse(subscribers.map(row => row.email).join(", "), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const [total, unsubscribed, campaigns, accountEmails, optedOut, suppressed] = await Promise.all([prisma.newsletterSubscriber.count({ where: { status: "subscribed" } }), prisma.newsletterSubscriber.count({ where: { status: "unsubscribed" } }), prisma.newsletterCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 20 }), prisma.user.findMany({ where: { status: "ACTIVE", role: { not: "ADMIN" }, email: { not: "" } }, select: { email: true } }), prisma.newsletterSubscriber.findMany({ where: { OR: [{ status: { not: "subscribed" } }, { unsubscribedAt: { not: null } }] }, select: { email: true } }), prisma.teamOutreachSuppression.findMany({ select: { email: true } })]);
  const excludedEmails = new Set([...optedOut.map(row => row.email.toLowerCase()), ...suppressed.map(row => row.email.toLowerCase())]);
  const registeredUsers = accountEmails.filter(user => z.string().email().safeParse(user.email).success && !excludedEmails.has(user.email.toLowerCase())).length;
  return NextResponse.json({ total, unsubscribed, registeredUsers, campaigns, configured: getEmailConfig().enabled }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const admin = await requireRecentAdminPermission("system.manage");
  if ("error" in admin) return admin.error;
  if (!getEmailConfig().enabled) return NextResponse.json({ error: "Email sending is not enabled or configured in this environment." }, { status: 503 });
  try {
    const input = createSchema.parse(await request.json());
    if (input.imageUrl && !input.imageUrl.startsWith(`${getPublicAppUrl()}/api/public-uploads/site/newsletter/`)) return NextResponse.json({ error: "Upload campaign images through the newsletter composer." }, { status: 400 });
    const actorId = "sub" in admin ? Number(admin.sub) : null;
    let campaign = input.campaignId ? await prisma.newsletterCampaign.findUnique({ where: { id: input.campaignId } }) : null;
    if (!campaign) {
      let audienceMetadata: string | null = null;
      let recipientCount = 0;
      if (input.audience === "users") {
        const [users, optedOut, suppressed] = await Promise.all([
          prisma.user.findMany({ where: { status: "ACTIVE", role: { not: "ADMIN" }, email: { not: "" } }, orderBy: { id: "asc" }, select: { id: true, email: true } }),
          prisma.newsletterSubscriber.findMany({ where: { OR: [{ status: { not: "subscribed" } }, { unsubscribedAt: { not: null } }] }, select: { email: true } }),
          prisma.teamOutreachSuppression.findMany({ select: { email: true } })
        ]);
        const excluded = new Set([...optedOut.map(row => row.email.toLowerCase()), ...suppressed.map(row => row.email.toLowerCase())]);
        const userIds = users.filter(user => z.string().email().safeParse(user.email).success && !excluded.has(user.email.toLowerCase())).map(user => user.id);
        if (userIds.length > 100_000) return NextResponse.json({ error: "The selected account audience exceeds the campaign limit." }, { status: 400 });
        recipientCount = userIds.length;
        audienceMetadata = JSON.stringify({ kind: "registered_user_campaign_v1", userIds, theme: "founder_thank_you", format: input.format === "designed" ? "designed" : "plain_text" });
      } else recipientCount = await prisma.newsletterSubscriber.count({ where: { status: "subscribed" } });
      campaign = await prisma.newsletterCampaign.create({ data: { subject: input.subject, html: audienceMetadata ?? (input.format !== "designed" ? PLAIN_TEXT_CAMPAIGN_FORMAT : input.message), text: input.message, imageUrl: input.imageUrl || null, imageAlt: input.imageAlt || null, ctaLabel: input.ctaLabel || null, ctaUrl: input.ctaUrl || null, recipientCount, createdById: actorId, status: "sending" } });
      await prisma.auditLog.create({ data: { actorType: "admin", actorId, action: "NEWSLETTER_CAMPAIGN_CREATED", entity: "newsletter_campaign", entityId: String(campaign.id), metadata: { recipientCount } } });
    }
    if (input.audience === "users" && campaign.recipientCount === 0) {
      const completed = campaign.status === "sent" ? campaign : await prisma.newsletterCampaign.update({ where: { id: campaign.id }, data: { status: "sent", sentAt: new Date() } });
      return NextResponse.json({ campaign: completed, processed: 0, sent: 0, failed: 0, remaining: 0, complete: true });
    }
    if (["sent", "cancelled"].includes(campaign.status)) return NextResponse.json({ error: "This campaign has already finished." }, { status: 409 });
    if (input.audience === "users") {
      const audience = readRegisteredUserCampaign(campaign.html);
      if (!audience || audience.theme !== "founder_thank_you") return NextResponse.json({ error: "This campaign does not have a saved HYMN account audience." }, { status: 409 });
      const deliveryResponse = await deliverRegisteredUserCampaign(campaign, audience);
      const delivery = await deliveryResponse.json();
      if (!deliveryResponse.ok) return NextResponse.json(delivery, { status: deliveryResponse.status });
      const updatedCampaign = await prisma.newsletterCampaign.findUniqueOrThrow({ where: { id: campaign.id } });
      return NextResponse.json({ campaign: updatedCampaign, processed: delivery.processed, sent: delivery.sent, failed: delivery.failed, remaining: delivery.remaining, complete: delivery.remaining === 0 });
    }
    if (readRegisteredUserCampaign(campaign.html)) return NextResponse.json({ error: "Campaign audience does not match the selected recipient list." }, { status: 409 });
    const recipients = await prisma.newsletterSubscriber.findMany({ where: { status: "subscribed", id: { gt: campaign.cursorId } }, orderBy: { id: "asc" }, take: batchSize });
    let sent = 0, failed = 0;
    const deadline = Date.now() + 40_000;
    let lastProcessedId = campaign.cursorId;
    for (const recipient of recipients) {
      if (Date.now() + 1000 >= deadline) break;
      const eventKey = `newsletter:${campaign.id}:subscriber:${recipient.id}`;
      const prior = await prisma.emailLog.findUnique({ where: { eventKey }, select: { status: true } });
      if (prior?.status === "queued") return NextResponse.json({ error: "An interrupted send needs email-log review before this campaign can continue. No automatic retry was made to avoid duplicates.", campaignId: campaign.id }, { status: 409 });
      if (prior?.status === "sent") { sent += 1; lastProcessedId = recipient.id; continue; }
      const plainText = campaign.html === PLAIN_TEXT_CAMPAIGN_FORMAT;
      const content = newsletterEmail({ subject: campaign.subject, message: campaign.text, unsubscribeToken: recipient.unsubscribeToken, imageUrl: plainText ? null : campaign.imageUrl, imageAlt: campaign.imageAlt, ctaLabel: campaign.ctaLabel, ctaUrl: campaign.ctaUrl, plainText });
      const result = await sendTransactionalEmail({ to: recipient.email, timeoutMs: Math.max(1000, Math.min(8000, deadline - Date.now())), subject: campaign.subject, ...("html" in content ? { html: content.html } : {}), text: content.text, template: "newsletter_campaign", eventKey, entityType: "newsletter_campaign", entityId: campaign.id });
      if (result.status === "sent" || result.status === "duplicate_skipped" && prior?.status === "sent") sent += 1; else failed += 1;
      lastProcessedId = recipient.id;
    }
    const cursorId = lastProcessedId;
    const remaining = await prisma.newsletterSubscriber.count({ where: { status: "subscribed", id: { gt: cursorId } } });
    campaign = await prisma.newsletterCampaign.update({ where: { id: campaign.id }, data: { cursorId, sentCount: { increment: sent }, failedCount: { increment: failed }, status: remaining ? "sending" : campaign.failedCount + failed > 0 ? campaign.sentCount + sent > 0 ? "partial" : "failed" : "sent", ...(remaining ? {} : { sentAt: new Date() }) } });
    if (!remaining) await prisma.auditLog.create({ data: { actorType: "admin", actorId, action: "NEWSLETTER_CAMPAIGN_COMPLETED", entity: "newsletter_campaign", entityId: String(campaign.id), metadata: { sentCount: campaign.sentCount, failedCount: campaign.failedCount } } });
    return NextResponse.json({ campaign, processed: sent + failed, sent, failed, remaining, complete: remaining === 0 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send newsletter batch." }, { status: 400 }); }
}
