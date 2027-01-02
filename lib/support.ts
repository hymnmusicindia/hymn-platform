import 'server-only';
import { z } from 'zod';
import { isConfiguredAdminEmail } from './auth-role';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { mapSupportTicket, createNotification } from './db';
import type { SupportDetails } from './types';
import { sendTransactionalEmail } from './email/send-transactional-email';
import { enqueueSupportAutomation } from './support-automation-queue';
import { getEmailConfig } from './email/email-client';
import { emailLayout } from './email/email-templates';
import { getPublicAppUrl } from './public-app-url';
import { supportService } from './support-catalogue';

export class SupportError extends Error { constructor(message: string, public status = 400) { super(message); } }
export const supportDetails = (value: unknown): SupportDetails => value && typeof value === 'object' && !Array.isArray(value) ? value as SupportDetails : {};
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const email = z.string().trim().email().max(320);
async function cancelLinkedCallbacks(tx: Prisma.TransactionClient, ticketId: number, reason: string) {
  const tasks = await tx.teamTask.findMany({ where: { status: { notIn: ['COMPLETED', 'CANCELLED'] }, followUpContext: { path: ['kind'], equals: 'SUPPORT_CALLBACK' }, OR: [{ recordType: 'support', recordId: ticketId }, { eventKey: { startsWith: 'support-call:' }, AND: [{ followUpContext: { path: ['referenceId'], equals: String(ticketId) } }] }] }, select: { id: true } });
  if (!tasks.length) return;
  const ids = tasks.map(task => task.id);
  await tx.teamCalendarEvent.updateMany({ where: { followUpTaskId: { in: ids }, status: 'SCHEDULED' }, data: { status: 'CANCELLED', version: { increment: 1 }, scheduleRevision: { increment: 1 } } });
  await tx.teamTask.updateMany({ where: { id: { in: ids }, status: { notIn: ['COMPLETED', 'CANCELLED'] } }, data: { status: 'CANCELLED', blocker: reason, version: { increment: 1 } } });
}
export async function validateSupportDetails(body: Record<string, unknown>, user: {id:number; email:string}) {
  const parsed = email.safeParse(body.email === undefined ? user.email : body.email);
  if (!parsed.success) throw new SupportError('Enter a valid contact email address.');
  const upc = String(body.upc || '').trim();
  if (upc && !/^\d{12,14}$/.test(upc)) throw new SupportError('UPC must contain 12 to 14 digits, or leave it blank.');
  const ids = z.array(z.number().int().positive()).max(3).safeParse(body.screenshotIds || []);
  if (!ids.success || new Set(ids.data).size !== ids.data.length) throw new SupportError('Attach up to three screenshots.');
  if (ids.data.length && await prisma.storedAsset.count({ where: { id: { in: ids.data }, ownerUserId:user.id, assetType:'private_support_screenshot', deletedAt:null } }) !== ids.data.length) throw new SupportError('One of the screenshots is unavailable or does not belong to you.');
  const details: SupportDetails = { email:parsed.data.toLowerCase(), upc, screenshotIds:ids.data };
  if (body.serviceKey !== undefined) {
    const service = supportService(String(body.serviceKey));
    if (service.id !== body.serviceKey || !service.issues.some(issue => issue[0] === body.issueKey)) throw new SupportError('Choose a service and an issue belonging to it.');
    details.serviceKey = service.id; details.issueKey = String(body.issueKey);
    if (!['English', 'Hindi', 'Other'].includes(String(body.language || 'English'))) throw new SupportError('Choose a supported language preference.');
    details.language = String(body.language || 'English');
  }
  const id = (key: string) => { const raw = body[key]; if (raw === undefined || raw === null || raw === '') return null; const value = Number(raw); if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw new SupportError('Choose a valid related record.'); return value; };
  const releaseId = id('relatedReleaseId'), trackId = id('trackId');
  if (trackId && !releaseId) throw new SupportError('Select the release before selecting its track.');
  if (releaseId) {
    const release = await prisma.release.findFirst({ where: { id: releaseId, OR: [{ ownerUserId: user.id }, { ownerUserId: null, userId: user.id, releaseSource: { not: 'ADMIN_MANUAL' } }] }, select: { title: true, upc: true, tracks: { select: { id: true, title: true, trackNumber: true } } } });
    if (!release) throw new SupportError('Release not found.', 404);
    details.releaseTitle = release.title; if (!upc && release.upc) details.upc = release.upc;
    if (trackId) { const track = release.tracks.find(track => track.id === trackId); if (!track) throw new SupportError('This track does not belong to the selected release.', 404); details.trackId = track.id; details.trackTitle = track.title; details.trackNumber = track.trackNumber; }
  }
  const orderId = id('relatedOrderId'), projectId = id('relatedStudioOrderId');
  if (orderId) { const order = await prisma.checkoutOrder.findFirst({ where: { id: orderId, userId: user.id }, select: { id: true, productId: true } }); if (!order) throw new SupportError('Order not found.', 404); details.relatedOrderId = order.id; details.orderLabel = `${order.productId} · Order #${order.id}`; }
  if (projectId) { const project = await prisma.studioServiceOrder.findFirst({ where: { id: projectId, customerId: user.id }, select: { id: true, publicId: true, projectTitle: true } }); if (!project) throw new SupportError('Studio project not found.', 404); details.relatedStudioOrderId = project.id; details.projectTitle = project.projectTitle; details.projectPublicId = project.publicId; }
  if (body.callbackRequested === true) Object.assign(details, callbackDetails(body));
  return details;
}

/** Customer messages are durable in-app records, never outbound email jobs. */
export async function supportCustomerAction(ticketId: number, userId: number, body: Record<string, unknown>) {
  const input = z.object({ requestKey: z.string().uuid(), action: z.enum(['customer-reply', 'customer-follow-up', 'customer-close']), message: z.string().trim().max(10000).optional(), screenshotIds: z.array(z.number().int().positive()).max(3).default([]) }).safeParse(body);
  if (!input.success) throw new SupportError('Check your message and retry.');
  const value = input.data;
  if (new Set(value.screenshotIds).size !== value.screenshotIds.length || (value.action !== 'customer-reply' && value.screenshotIds.length)) throw new SupportError('Attach up to three unique files to a reply.');
  if (value.action === 'customer-reply' && (value.message?.length || 0) < 1) throw new SupportError('Write a message before sending.');
  const message = value.action === 'customer-close' ? 'The customer closed this request.' : value.action === 'customer-follow-up' ? value.message || 'The customer requested an update on this request.' : value.message!;
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket || ticket.userId !== userId) throw new SupportError('Ticket not found.', 404);
    const key = `support-customer:${userId}:${ticketId}:${value.requestKey}`;
    const prior = await tx.supportReply.findUnique({ where: { requestKey: key } });
    if (prior) { if (prior.body !== message || prior.kind !== value.action || JSON.stringify(supportDetails(ticket.details).messageAttachments?.[prior.id] || []) !== JSON.stringify(value.screenshotIds)) throw new SupportError('This request was already recorded. Refresh the conversation.', 409); return readSupportTicketIn(tx, ticketId); }
    if (ticket.status === 'CLOSED') { if (value.action === 'customer-close') return readSupportTicketIn(tx, ticketId); throw new SupportError('This request is closed. Please start a new request.', 409); }
    if (value.screenshotIds.length && await tx.storedAsset.count({ where: { id: { in: value.screenshotIds }, ownerUserId: userId, assetType: 'private_support_screenshot', deletedAt: null } }) !== value.screenshotIds.length) throw new SupportError('Attachment unavailable.', 404);
    const reply = await tx.supportReply.create({ data: { ticketId, authorId: userId, requestKey: key, kind: value.action, subject: ticket.subject, recipient: '', body: message, status: 'RECEIVED' } });
    if (value.screenshotIds.length) { const details = supportDetails(ticket.details); await tx.supportTicket.update({ where: { id: ticketId }, data: { details: json({ ...details, screenshotIds: [...new Set([...(details.screenshotIds || []), ...value.screenshotIds])], messageAttachments: { ...details.messageAttachments, [reply.id]: value.screenshotIds } }) } }); }
    await tx.supportTicket.update({ where: { id: ticketId }, data: { status: value.action === 'customer-close' ? 'CLOSED' : ticket.status === 'RESOLVED' ? 'OPEN' : ticket.status, updatedAt: new Date(Math.max(Date.now(), ticket.updatedAt.getTime() + 1)) } });
    if (value.action !== 'customer-close') await tx.adminTask.upsert({ where: { eventKey: `support:${ticketId}:customer:${value.requestKey}` }, create: { eventKey: `support:${ticketId}:customer:${value.requestKey}`, type: 'Support follow-up', priority: ticket.priority === 'high' ? 'high' : 'normal', title: ticket.subject, body: 'The customer added a message or requested an update.', href: `/admin?tab=support&ticketId=${ticketId}`, entityType: 'support_ticket', entityId: String(ticketId) }, update: {} });
    if (value.action === 'customer-close') {
      await tx.adminTask.updateMany({ where: { entityType: 'support_ticket', entityId: String(ticketId), type: { in: ['Support Ticket Open', 'Support follow-up', 'Support callback'] }, status: { not: 'resolved' } }, data: { status: 'resolved', resolvedAt: new Date(), resolutionNote: 'Customer closed the request.' } });
      await cancelLinkedCallbacks(tx, ticketId, 'Customer closed the support request; do not place another callback.');
      const details = supportDetails(ticket.details); if (['REQUESTED', 'ASSIGNED'].includes(details.callbackStatus || '')) await tx.supportTicket.update({ where: { id: ticketId }, data: { details: json({ ...details, callbackStatus: 'CANCELLED' }) } });
    }
    await tx.auditLog.create({ data: { actorType: 'user', actorId: userId, action: `support.${value.action}`, entity: 'support_ticket', entityId: String(ticketId) } });
    return readSupportTicketIn(tx, ticketId);
  });
  if (value.action !== 'customer-close') await enqueueSupportAutomation(ticketId, result.updatedAt);
  return result;
}

export async function updateSupportOperations(ticketId: number, body: Record<string, unknown>) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new SupportError('Ticket not found.', 404);
    if (body.expectedUpdatedAt !== undefined && String(body.expectedUpdatedAt) !== ticket.updatedAt.toISOString()) throw new SupportError('This request changed. Refresh before updating it.', 409);
    const data: Prisma.SupportTicketUpdateInput = { updatedAt: new Date(Math.max(Date.now(), ticket.updatedAt.getTime() + 1)) };
    if (body.action === 'update-priority') { if (!['normal', 'high'].includes(String(body.priority))) throw new SupportError('Choose a valid priority.'); data.priority = String(body.priority); }
    else { if (!['open', 'in_progress', 'resolved', 'closed'].includes(String(body.status))) throw new SupportError('Choose a valid status.'); data.status = String(body.status).toUpperCase() as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'; }
    await tx.supportTicket.update({ where: { id: ticketId }, data });
    if (['resolved', 'closed'].includes(String(body.status))) {
      await tx.adminTask.updateMany({ where: { entityType: 'support_ticket', entityId: String(ticketId), type: { in: ['Support Ticket Open', 'Support follow-up', 'Support callback'] }, status: { not: 'resolved' } }, data: { status: 'resolved', resolvedAt: new Date(), resolutionNote: `Support request ${String(body.status)}.` } });
      await cancelLinkedCallbacks(tx, ticketId, 'Support request resolved or closed; any further callback needs a new request.');
      const details = supportDetails(ticket.details); if (['REQUESTED', 'ASSIGNED'].includes(details.callbackStatus || '')) await tx.supportTicket.update({ where: { id: ticketId }, data: { details: json({ ...details, callbackStatus: 'CANCELLED' }) } });
    }
    return readSupportTicketIn(tx, ticketId);
  });
}
export function callbackDetails(body: Record<string, unknown>): SupportDetails {
  const phone = String(body.callbackPhone || '').replace(/[\s().-]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new SupportError('Enter a callback number with country code, for example +919876543210.');
  return { callbackPhone:phone, callbackRequestedAt:new Date().toISOString(), callbackStatus:'REQUESTED', callbackPreference:String(body.callbackPreference || '').trim().slice(0,300) };
}
export async function readSupportTicket(id:number) {
  const ticket = await prisma.supportTicket.findUnique({ where:{id}, include:{ replies:{orderBy:{createdAt:'asc'}} } });
  return ticket ? mapSupportTicket(ticket) : null;
}
export async function changeSupportCallback(id:number, userId:number | null, body:Record<string, unknown>) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${id} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({where:{id}});
    if (!ticket || (userId !== null && ticket.userId !== userId)) throw new SupportError('Ticket not found.',404);
    if (['CLOSED','RESOLVED'].includes(ticket.status)) throw new SupportError('Open a new request for further assistance.');
    const details = supportDetails(ticket.details);
    if (body.action === 'callback-no-answer' || body.action === 'callback-contacted') {
      if (!details.callbackRequestedAt || !['REQUESTED','ASSIGNED'].includes(details.callbackStatus || '')) throw new SupportError('There is no pending callback to record.',409);
      if (String(body.notes || '').trim().length < 3) throw new SupportError('Record a short note about the actual call attempt.');
      details.callbackStatus = body.action === 'callback-no-answer' ? 'NO_ANSWER' : 'CONTACTED'; details.callbackAttemptAt = new Date().toISOString();
    } else {
      if (['REQUESTED','ASSIGNED'].includes(details.callbackStatus || '')) throw new SupportError('Your callback is already requested. The team will follow up.',409);
      Object.assign(details, callbackDetails(body));
    }
    await tx.supportTicket.update({where:{id},data:{details:json(details)}});
    if (body.action === 'callback-contacted') await cancelLinkedCallbacks(tx, id, 'Support recorded customer contact; the duplicate pending callback is no longer needed.');
    return readSupportTicketIn(tx,id);
  });
}
export async function retrySupportReply(ticketId:number, body:Record<string, unknown>, authorId:number) {
  if (body.confirmedNotSent !== true || String(body.reason || '').trim().length < 10) throw new SupportError('Check the email logs and record why delivery was not completed before retrying.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const reply = await tx.supportReply.findFirst({where:{id:String(body.replyId),ticketId,status:'REVIEW'}});
    if (!reply) throw new SupportError('This message is not awaiting delivery review.',409);
    const log = await tx.emailLog.findUnique({where:{eventKey:`support-reply:${reply.id}:${reply.attempt}`}});
    if (log?.status === 'sent') throw new SupportError('The email provider already accepted this message. Do not resend.',409);
    await tx.auditLog.create({data:{actorType:'admin',actorId:authorId || null,actorRole:'support',action:'support.email_retry_reviewed',entity:'support_ticket',entityId:String(ticketId),reason:String(body.reason).slice(0,2000),newValue:{replyId:reply.id}}});
    return tx.supportReply.update({where:{id:reply.id},data:{status:'QUEUED',error:null,attempt:{increment:1}}});
  });
}
async function readSupportTicketIn(tx:Prisma.TransactionClient,id:number) {
  return mapSupportTicket(await tx.supportTicket.findUniqueOrThrow({where:{id},include:{replies:{orderBy:{createdAt:'asc'}}}}));
}
export async function queueSupportReply(ticketId:number, authorId:number, body:Record<string, unknown>) {
  const input = z.object({ requestKey:z.string().uuid(), kind:z.enum(['solution','missed-call']), subject:z.string().trim().min(3).max(200).refine(s=>!/[\r\n]/.test(s)), body:z.string().trim().min(10).max(10000), reviewed:z.literal(true) }).safeParse(body);
  if (!input.success) throw new SupportError('Review the recipient, subject and message before sending.');
  const data = input.data;
  if (/\[Add the solution/i.test(data.body)) throw new SupportError('Replace the template placeholder with the actual solution.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({where:{id:ticketId},include:{user:{select:{email:true}}}});
    if (!ticket) throw new SupportError('Ticket not found.',404);
    const details = supportDetails(ticket.details);
    const recipient = email.safeParse(details.email || ticket.user.email);
    if (!recipient.success) throw new SupportError('This ticket does not have a valid recipient.');
    if (data.kind === 'missed-call' && (details.callbackStatus !== 'NO_ANSWER' || !details.callbackAttemptAt)) throw new SupportError('Record an unanswered call before using this template.',409);
    const requestKey = data.kind === 'missed-call' ? `support:${ticketId}:missed:${details.callbackAttemptAt}` : `support:${ticketId}:${data.requestKey}`;
    const prior = await tx.supportReply.findUnique({where:{requestKey}});
    if (prior) {
      if (prior.subject !== data.subject || prior.body !== data.body) throw new SupportError('This message was already queued. Refresh to see its status.',409);
      return prior;
    }
    const reply = await tx.supportReply.create({data:{ticketId,authorId,requestKey,kind:data.kind,recipient:recipient.data,subject:data.subject,body:data.body}});
    await tx.auditLog.create({data:{actorType:'admin',actorId:authorId || null,actorRole:'support',action:'support.email_queued',entity:'support_ticket',entityId:String(ticketId),newValue:{replyId:reply.id,kind:data.kind}}});
    return reply;
  });
}
/** Durable outbox: atomic claims; ambiguous delivery is held for review, never resent automatically. */
export async function processSupportMail(id?:string, deliver = sendTransactionalEmail) {
  const deadline = Date.now() + 40000;
  await prisma.supportReply.updateMany({where:{status:'SENDING',...(id?{id}:{}),updatedAt:{lt:new Date(Date.now()-300000)}},data:{status:'REVIEW',error:'Delivery interrupted; inspect email logs before resending.'}});
  const uncertain = await prisma.supportReply.findMany({where:{status:'REVIEW',...(id?{id}:{})},include:{ticket:true},orderBy:{updatedAt:'asc'},take:10});
  for (const reply of uncertain) {
    const log = await prisma.emailLog.findUnique({where:{eventKey:`support-reply:${reply.id}:${reply.attempt}`},select:{status:true}});
    if(log?.status === 'sent') await prisma.supportReply.updateMany({where:{id:reply.id,status:'REVIEW'},data:{status:'SENT',error:null}});
  }
  if (!getEmailConfig().enabled) return { queued:true, configured:false };
  const jobs = await prisma.supportReply.findMany({where:{status:'QUEUED',...(id?{id}:{})},include:{ticket:true},orderBy:{createdAt:'asc'},take:id?1:3});
  let processed = 0;
  for (const job of jobs) {
    if (deadline - Date.now() < 30000) break;
    if (job.kind.startsWith('assistant') && (['CLOSED','RESOLVED'].includes(job.ticket.status) || await prisma.supportReply.count({where:{ticketId:job.ticketId,id:{not:job.id},createdAt:{gt:job.createdAt}}}))) {
      await prisma.supportReply.updateMany({where:{id:job.id,status:'QUEUED'},data:{status:'CANCELLED',error:'Conversation changed before the automated email was sent.'}});
      continue;
    }
    if (!(await prisma.supportReply.updateMany({where:{id:job.id,status:'QUEUED'},data:{status:'SENDING'}})).count) continue;
    processed++;
    try {
      const url = `${getPublicAppUrl()}/dashboard?tab=support&ticketId=${job.ticketId}`;
      const author = job.authorId ? await prisma.user.findUnique({where:{id:job.authorId},select:{name:true,email:true}}) : null;
      const member = job.authorId ? await prisma.teamMember.findFirst({where:{userId:job.authorId,status:'ACTIVE'},select:{jobTitle:true},orderBy:{joinedAt:'asc'}}) : null;
      const automated = job.kind.startsWith('assistant');
      const name = automated ? 'HYMN AI Support' : author?.name?.trim() || 'HYMN Support';
      const title = automated ? 'Automated support, HYMN Music' : author && isConfiguredAdminEmail(author.email) && name.toLowerCase() === 'aditya ujjain' ? 'Founder, HYMN Music' : `${member?.jobTitle || 'Customer Support'}, HYMN Music`;
      const signedBody = `${job.body}\n\nWriting to you: ${name}\n${title}\n\nIf you have any questions, kindly reply to this email.`;
      const originalQuery = `Your original request #${job.ticketId}: ${job.ticket.subject}\n\n${job.ticket.message}`;
      const quotedQuery = originalQuery.split(/\r?\n/).map(line => `> ${line}`).join('\n');
      const result = await deliver({to:job.recipient,subject:job.subject,template:'support_reply',eventKey:`support-reply:${job.id}:${job.attempt}`,userId:job.ticket.userId,entityType:'support_ticket',entityId:job.ticketId,senderName:automated ? 'HYMN AI Support' : `${name} | HYMN Support`,timeoutMs:10000,text:`${signedBody}\n\n${quotedQuery}\n\nView your ticket: ${url}`,html:emailLayout({title:job.kind==='missed-call'?'Let us arrange another call':'Your HYMN support update',body:signedBody,preserveNames:[name],ctaLabel:job.kind==='missed-call'?'Reschedule a callback':'View support ticket',ctaUrl:url,notice:originalQuery})});
      await prisma.supportReply.update({where:{id:job.id},data:{status:result.status==='sent'?'SENT':'REVIEW',error:result.status==='sent'?null:result.error || 'Inspect email logs before sending again.'}});
      if (result.status==='sent') await createNotification({userId:job.ticket.userId,title:automated ? 'HYMN AI Support replied' : 'HYMN Support replied',body:`An update on "${job.ticket.subject}" is available in your support history and email.`,type:'system',href:url,actionLabel:'View ticket',eventKey:`support-reply:${job.id}`});
    } catch { await prisma.supportReply.updateMany({where:{id:job.id,status:'SENDING'},data:{status:'REVIEW',error:'Delivery could not be confirmed. Inspect email logs before resending.'}}); }
  }
  return {processed,configured:true};
}

/** Direct chat messages are delivered in-app, independently of the email outbox. */
export async function supportStaffMessage(ticketId: number, authorId: number, body: Record<string, unknown>) {
  const input = z.object({ requestKey: z.string().uuid(), message: z.string().trim().min(1).max(10000) }).safeParse(body);
  if (!input.success) throw new SupportError('Write a message before sending.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new SupportError('Ticket not found.', 404);
    const requestKey = `support-chat:${authorId}:${ticketId}:${input.data.requestKey}`;
    const prior = await tx.supportReply.findUnique({ where: { requestKey } });
    if (prior) { if (prior.body !== input.data.message) throw new SupportError('Message already recorded.', 409); return readSupportTicketIn(tx, ticketId); }
    if (ticket.status === 'CLOSED') throw new SupportError('Reopen the request before replying.', 409);
    await tx.supportReply.create({ data: { ticketId, authorId, requestKey, kind: 'staff-chat', recipient: '', subject: ticket.subject, body: input.data.message, status: 'DELIVERED' } });
    await tx.supportTicket.update({ where: { id: ticketId }, data: { status: 'IN_PROGRESS', updatedAt: new Date(Math.max(Date.now(), ticket.updatedAt.getTime() + 1)) } });
    await tx.auditLog.create({ data: { actorType: 'admin', actorId: authorId || null, action: 'support.chat_reply', entity: 'support_ticket', entityId: String(ticketId) } });
    return readSupportTicketIn(tx, ticketId);
  });
}
export async function reviewSupportTicket(ticketId: number, userId: number, body: Record<string, unknown>) {
  const input = z.object({ stars: z.number().int().min(1).max(5), remarks: z.string().trim().max(2000).default('') }).safeParse(body);
  if (!input.success) throw new SupportError('Choose one to five stars and keep remarks under 2,000 characters.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM support_tickets WHERE id = ${ticketId} FOR UPDATE`;
    const ticket = await tx.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket || ticket.userId !== userId) throw new SupportError('Ticket not found.', 404);
    if (ticket.status !== 'CLOSED') throw new SupportError('Close the request before reviewing it.', 409);
    const details = supportDetails(ticket.details);
    if (details.review) { if (details.review.stars !== input.data.stars || details.review.remarks !== input.data.remarks) throw new SupportError('A review has already been submitted.', 409); return readSupportTicketIn(tx, ticketId); }
    await tx.supportTicket.update({ where: { id: ticketId }, data: { details: json({ ...details, review: { ...input.data, createdAt: new Date().toISOString() } }) } });
    await tx.auditLog.create({ data: { actorType: 'user', actorId: userId, action: 'support.reviewed', entity: 'support_ticket', entityId: String(ticketId), newValue: { stars: input.data.stars } } });
    return readSupportTicketIn(tx, ticketId);
  });
}
