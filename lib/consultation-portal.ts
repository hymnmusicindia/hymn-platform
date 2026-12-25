import "server-only";
import { Prisma, ConsultationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { contactNumberToE164 } from "@/lib/contact-phone-countries";
import { activeWindows, acceptsAssignmentsNow } from "@/lib/team/availability-rules";
import { CONSULTATION_INTERESTS, CONSULTATION_STATUSES, consultationSlotsForMember } from "@/lib/consultation-domain";
import { z } from "zod";
import { allocateCustomerCall, loadCallAllocation } from "./team/call-assignment";
import { syncConsultationTask } from "./team/consultation-work";
import { queueAppointment } from "./team/appointments";
import { callDayLimit } from "./team/daily-call-policy";
import { indiaWorkday } from "./team/daily-work";
import { arConsultationQuote, AR_PRICING_VERSION, AR_RATE_LABEL } from './ar-consultation-pricing';

const interestIds = CONSULTATION_INTERESTS.map(item => item.id) as [string, ...string[]];
const consultationConsentVersion = "consultation-privacy-v2";
const funnelEventIds = [
  "CONSULTATION_PAGE_VIEWED",
  "CTA_CLICKED",
  "NAME_SUBMITTED",
  "AUTHENTICATION_STARTED",
  "AUTHENTICATION_COMPLETED",
  "PHONE_SUBMITTED",
  "INTERESTS_SELECTED",
  "SLOT_SELECTED",
  "CONSULTATION_SUBMITTED"
] as const;
export const submitSchema = z.object({
  idempotencyKey: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  dialCode: z.string().regex(/^\d{1,3}$/),
  phone: z.string().trim().min(1).max(24),
  interests: z.array(z.enum(interestIds)).min(1).max(7),
  otherRequirement: z.string().trim().max(2000),
  callbackAt: z.string().datetime({ offset: true }).nullable(),
  source: z.string().trim().min(1).max(80),
  campaign: z.string().trim().max(160),
  referralUrl: z.string().max(1000),
  landingPageUrl: z.string().max(1000),
  referrer: z.string().max(1000),
  firstTouchSource: z.string().trim().min(1).max(80),
  latestTouchSource: z.string().trim().min(1).max(80),
  utm: z.object({
    source: z.string().max(160),
    medium: z.string().max(160),
    campaign: z.string().max(160),
    content: z.string().max(160),
    term: z.string().max(160)
  }).strict(),
  funnelEvents: z.array(z.enum(funnelEventIds)).max(20),
  consent: z.literal(true),
  marketingConsent: z.boolean(),
  arFeeConsent: z.boolean().optional(),
  arHours: z.number().int().min(1).max(8).optional(),
  arPricingVersion: z.literal(AR_PRICING_VERSION).optional()
}).strict().superRefine((data, ctx) => {
  if(data.interests.includes('ARTIST_DEVELOPMENT') && (!data.arFeeConsent || data.arPricingVersion !== AR_PRICING_VERSION)) ctx.addIssue({code:'custom',path:['arFeeConsent'],message:`Accept the current A&R consultation fee of ${AR_RATE_LABEL}.`});
  if (new Set(data.interests).size !== data.interests.length) ctx.addIssue({ code: "custom", path: ["interests"], message: "Remove duplicate service selections." });
  if (data.interests.includes("OTHER") && !data.otherRequirement) ctx.addIssue({ code: "custom", path: ["otherRequirement"], message: "Tell us what you are looking for." });
});

export class ConsultationPortalError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

const cardInterest: Record<string, string> = {
  ARTIST_DEVELOPMENT: "ARTIST_DEVELOPMENT",
  DISTRIBUTION: "DISTRIBUTION",
  BEAT_SALES: "BEAT_SALES",
  BEAT_PURCHASE: "BEAT_PURCHASE",
  BECOME_ENGINEER: "BECOME_ENGINEER",
  MIX_MASTER: "MIX_MASTER",
  PLAYLIST_CURATION: "PLAYLIST_CURATION",
  OTHER: "OTHER"
};
const normaliseCardPhone = (value: string) => value.replace(/[^\d+]/g, "").slice(0, 40);

function slotWindow(now = new Date()) {
  const after = new Date((Math.floor(now.getTime() / (30 * 60_000)) + 1) * (30 * 60_000));
  return { after, until: new Date(now.getTime() + 14 * 86400_000) };
}

async function eligibleMembers(db: Prisma.TransactionClient | typeof prisma, workspaceId: string) {
  const members = await db.teamMember.findMany({
    where: { workspaceId, status: "ACTIVE", availability: "AVAILABLE", role: { owner: false }, user: { status: "ACTIVE" } },
    include: { role: true, user: { select: { name: true } } },
    orderBy: { id: "asc" }
  });
  return members.filter(member =>
    member.role.permissions.includes("crm.prospects.view") &&
    member.role.permissions.includes("crm.outreach.manage") &&
    member.role.permissions.includes("calendar.manage") &&
    member.role.permissions.includes("tasks.update") &&
    acceptsAssignmentsNow(member.preferences)
  );
}

export async function consultationProfile(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, mobile: true, role: true, status: true } });
  if (!user || user.status !== "ACTIVE") throw new ConsultationPortalError("Sign in with an active HYMN account to continue.", 403);
  return { id: user.id, name: user.name, email: user.email, mobile: user.mobile };
}

export async function consultationAvailability(now = new Date()) {
  const workspace = await prisma.teamWorkspace.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!workspace) return { timezone: "Asia/Kolkata", dates: [] };
  const { after, until } = slotWindow(now);
  const members = await eligibleMembers(prisma, workspace.id);
  if (!members.length) return { timezone: "Asia/Kolkata", dates: [] };
  const reservations = await prisma.teamCalendarEvent.findMany({
    where: { workspaceId: workspace.id, assigneeId: { in: members.map(member => member.id) }, status: "SCHEDULED", startsAt: { gte: new Date(after.getTime() - 7 * 86400_000), lt: until } },
    select: { assigneeId: true, kind: true, startsAt: true, endsAt: true }
  });
  const capacity = await loadCallAllocation(prisma, workspace.id, after);
  const availableByTime = new Map<number, number>();
  for (const member of members) {
    const memberReservations = reservations.filter(event => event.assigneeId === member.id);
    const days = new Map<string, boolean>();
    for (const slot of consultationSlotsForMember(member.preferences, memberReservations, after, until)) {
      const { day, start, end } = indiaWorkday(slot);
      if (!days.has(day)) {
        const used = capacity.tasks.filter(task => task.ownerId === member.id && task.dueAt && task.dueAt >= start && task.dueAt < end).length + capacity.events.filter(event => event.assigneeId === member.id && !event.followUpTaskId && ["CALL", "FOLLOW_UP"].includes(event.kind) && event.startsAt >= start && event.startsAt < end).length;
        const minutes = activeWindows(member.preferences, start, end).reduce((sum, window) => sum + (window.endsAt.getTime() - window.startsAt.getTime()) / 60000, 0);
        days.set(day, used < callDayLimit(member.preferences, minutes));
      }
      if (!days.get(day)) continue;
      availableByTime.set(slot.getTime(), (availableByTime.get(slot.getTime()) || 0) + 1);
    }
  }
  const dates = new Map<string, string[]>();
  for (const [timestamp, count] of [...availableByTime].sort(([a], [b]) => a - b)) {
    if (!count) continue;
    const startsAt = new Date(timestamp);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(startsAt);
    dates.set(day, [...(dates.get(day) || []), startsAt.toISOString()]);
  }
  return { timezone: "Asia/Kolkata", dates: [...dates].map(([date, slots]) => ({ date, slots })) };
}

function sourceLabel(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9 _.-]/g, "").slice(0, 80) || "website";
}

async function notifyMember(tx: Prisma.TransactionClient, memberId: string, title: string, href: string) {
  const member = await tx.teamMember.findUnique({ where: { id: memberId }, select: { status: true, preferences: true } });
  if (member?.status === "ACTIVE" && (member.preferences as { notifications?: boolean }).notifications !== false) {
    await tx.teamNotification.create({ data: { memberId, title, href } });
  }
}

export async function submitConsultation(userId: number, raw: unknown, paidOrderId?: string) {
  const data = submitSchema.parse(raw);
  const quote = arConsultationQuote(data.interests, data.arHours);
  const pricing = quote ? {...quote,paymentStatus:'PAID' as const} : null;
  const feeNote = pricing ? `HYMN A&R: ${pricing.hours} hour(s), INR ${pricing.amountMinor/100} paid. First hour INR 600; subsequent hours INR 400/hour. Callback to arrange the paid session.` : '';
  if (pricing && !paidOrderId) throw new ConsultationPortalError('Complete secure payment before requesting your A&R session.',402);
  const mobile = contactNumberToE164(data.dialCode, data.phone);
  const callbackAt = data.callbackAt ? new Date(data.callbackAt) : null;
  if (callbackAt && (!Number.isFinite(callbackAt.getTime()) || callbackAt <= new Date() || callbackAt.getTime() > Date.now() + 14 * 86400000)) {
    throw new ConsultationPortalError("Choose a preferred callback time in the future.", 400);
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, status: true } });
  if (!user || user.status !== "ACTIVE") throw new ConsultationPortalError("Sign in with an active HYMN account to continue.", 403);
  const workspace = await prisma.teamWorkspace.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!workspace) throw new ConsultationPortalError("Consultation booking is temporarily unavailable. Please try again later.", 503);

  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM team_workspaces WHERE id = ${workspace.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    if(pricing) {
      const payment = await tx.arConsultationPayment.findUnique({where:{id:paidOrderId}});
      if(!payment || payment.userId!==userId || payment.requestKey!==data.idempotencyKey || !payment.paidAt || !payment.razorpayPaymentId || payment.currency!=='INR' || payment.hours!==pricing.hours || payment.amountMinor!==pricing.amountMinor || payment.pricingVersion!==AR_PRICING_VERSION) throw new ConsultationPortalError('A verified payment matching this session is required.',402);
    }
    const previous = await tx.consultationRequest.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: data.idempotencyKey } }, include: { assignedMember: { include: { user: { select: { name: true } } } } } });
    if (previous) {
      const quote = await tx.consultationActivity.findFirst({where:{consultationId:previous.id,kind:'AR_FEE_QUOTE'},orderBy:{createdAt:'asc'},select:{metadata:true}});
      return { request: previous, duplicate: true, pricing: quote?.metadata ?? null };
    }
    const account = await tx.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, status: true, mobile: true } });
    if (!account || account.status !== "ACTIVE") throw new ConsultationPortalError("Your HYMN account is no longer active.", 403);
    const owner = await tx.teamMember.findFirst({ where: { workspaceId: workspace.id, status: "ACTIVE", role: { owner: true } }, orderBy: { joinedAt: "asc" }, select: { id: true } });
    if (!owner) throw new ConsultationPortalError("The HYMN team cannot accept consultation requests right now. Please try again later.", 503);
    const linkedCard = await tx.teamClient.findUnique({ where: { userId } });
    const card = linkedCard?.workspaceId === workspace.id ? linkedCard : null;
    const reusable = card || await tx.teamClient.findFirst({
      where: { workspaceId: workspace.id, userId: null, mergedIntoId: null, status: "ACTIVE", OR: [{ email: { equals: account.email, mode: "insensitive" } }, { secondaryEmail: { equals: account.email, mode: "insensitive" } }, { additionalEmails: { has: account.email.toLowerCase() } }] },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }]
    });
    const previousPhone = reusable ? normaliseCardPhone(reusable.phone) : "";
    const alternatePhones = reusable
      ? [...new Set([...reusable.alternatePhones.map(normaliseCardPhone), ...(previousPhone && previousPhone !== mobile ? [previousPhone] : [])].filter(value => value && value !== mobile))]
      : [];
    const interests = [...new Set([...data.interests.map(id => cardInterest[id]), ...(reusable?.interests || [])])];
    const client = reusable
      ? await tx.teamClient.update({ where: { id: reusable.id }, data: { userId, name: data.fullName, email: account.email, phone: mobile, alternatePhones, interests, version: { increment: 1 } } })
      : await tx.teamClient.create({ data: { workspaceId: workspace.id, ownerId: owner.id, userId, name: data.fullName, email: account.email, phone: mobile, interests } });
    await tx.user.update({ where: { id: userId }, data: { name: data.fullName, mobile } });

    const choice = await allocateCustomerCall(tx, { workspaceId: workspace.id, after: callbackAt || new Date(Date.now() + 1800000), exact: !!callbackAt, interests: data.interests, consultation: true });
    const assignee = choice?.member || null;
    let calendarEventId: string | null = null;
    if (callbackAt && choice) {
      const event = await tx.teamCalendarEvent.create({ data: { workspaceId: workspace.id, creatorId: owner.id, assigneeId: choice.member.id, clientId: client.id, kind: "CALL", title: `${data.fullName} ? ${data.interests.join(", ")}`, startsAt: callbackAt, endsAt: new Date(callbackAt.getTime() + 1800000), notes: feeNote || "Customer-requested consultation." } });
      calendarEventId = event.id;
      await queueAppointment(tx, event);
    }
    const status = assignee ? callbackAt ? ConsultationStatus.CALLBACK_SCHEDULED : ConsultationStatus.ASSIGNED : ConsultationStatus.UNASSIGNED;
    const request = await tx.consultationRequest.create({
      data: {
        workspaceId: workspace.id,
        userId,
        clientId: client.id,
        assignedMemberId: assignee?.id || null,
        calendarEventId,
        fullName: data.fullName,
        email: account.email,
        phoneE164: mobile,
        dialCode: data.dialCode,
        interests: data.interests,
        otherRequirement: [data.otherRequirement,feeNote].filter(Boolean).join('\n'),
        source: sourceLabel(data.source),
        campaign: data.campaign || null,
        referralUrl: data.referralUrl || null,
        landingPageUrl: data.landingPageUrl || "/consultation",
        referrer: data.referrer || null,
        firstTouchSource: sourceLabel(data.firstTouchSource),
        latestTouchSource: sourceLabel(data.latestTouchSource),
        utm: data.utm as Prisma.InputJsonValue,
        funnelEvents: [...new Set([...data.funnelEvents, "CONSULTATION_SUBMITTED"])],
        idempotencyKey: data.idempotencyKey,
        preferredCallback: callbackAt,
        consentAt: new Date(),
        consentVersion: consultationConsentVersion,
        marketingConsent: data.marketingConsent,
        status
      },
      include: { assignedMember: { include: { user: { select: { name: true } } } } }
    });
    await syncConsultationTask(tx, request.id, owner.id);
    if(pricing) await tx.arConsultationPayment.update({where:{id:paidOrderId},data:{consultationId:request.id}});
    await tx.consultationActivity.create({ data: { consultationId: request.id, kind: "SUBMITTED", metadata: { source: request.source, campaign: request.campaign, status } } });
    if(pricing) await tx.consultationActivity.create({data:{consultationId:request.id,kind:'AR_FEE_QUOTE',message:feeNote,metadata:{...pricing,acceptedAt:new Date().toISOString()}}});
    for (const event of request.funnelEvents) {
      await tx.consultationActivity.create({ data: { consultationId: request.id, kind: "FUNNEL_EVENT", metadata: { event } } });
    }
    const consultationHref = `/team?workspace=${encodeURIComponent(workspace.id)}&module=consultations&consultation=${encodeURIComponent(request.id)}`;
    if (assignee) await notifyMember(tx, assignee.id, `New consultation request: ${data.fullName}`, consultationHref);
    else {
      const managers = await tx.teamMember.findMany({ where: { workspaceId: workspace.id, status: "ACTIVE", OR: [{ role: { owner: true } }, { role: { permissions: { has: "tasks.assign" } } }] }, select: { id: true } });
      for (const manager of managers) await notifyMember(tx, manager.id, `Unassigned consultation request: ${data.fullName}`, consultationHref);
    }
    return { request, duplicate: false, pricing };
  }, { maxWait: 10000, timeout: 30000 });

  return {
    id: result.request.id,
    appointmentEventId: result.request.calendarEventId,
    duplicate: result.duplicate,
    fullName: result.request.fullName,
    email: result.request.email,
    phone: result.request.phoneE164,
    interests: result.request.interests,
    preferredCallback: result.request.preferredCallback?.toISOString() || null,
    status: result.request.status,
    assigned: Boolean(result.request.assignedMemberId),
    assignedMember: result.request.assignedMember?.user.name || null,
    pricing: result.pricing
  };
}

export { CONSULTATION_STATUSES, funnelEventIds };
