import 'server-only';
import { randomUUID } from 'node:crypto';
import { prisma } from './prisma';
import { classifySupportQuestion } from './support-automation-answer';
import { operationsConfigured, operationsPool, operationsRows } from './hostinger-operations';
import { approvedSupportReply, supportRequiresHuman, supportHandoffReply } from './support-automation-policy';
import { processSupportMail, supportDetails } from './support';

type Job = { job_key: string; ticket_id: number; customer_version: string; attempts: number; created_at:number };
export async function processSupportAutomation() {
  if (!operationsConfigured() || process.env.SUPPORT_AUTOMATION_ENABLED !== 'true') return { enabled: false, processed: 0 };
  const pool = await operationsPool(), now = Date.now(), deadline = now + 40000;
  const settings = await operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='support-automation'");
  if (settings[0] && JSON.parse(settings[0].value_json).enabled===false) return {enabled:false,processed:0};
  const jobs = await operationsRows<Job>(`SELECT job_key,ticket_id,customer_version,attempts,created_at FROM hymn_support_jobs
    WHERE (state='pending' AND available_at<=?) OR (state='running' AND lease_until<?) ORDER BY created_at LIMIT 2`, [now,now]);
  let processed = 0;
  for (const job of jobs) {
    if (Date.now() > deadline) break;
    const token = randomUUID();
    const [claim] = await pool.execute<import('mysql2').ResultSetHeader>(`UPDATE hymn_support_jobs SET state='running',lease_token=?,lease_until=?,attempts=attempts+1,updated_at=?
      WHERE job_key=? AND ((state='pending' AND available_at<=?) OR (state='running' AND lease_until<?))`, [token,now+120000,now,job.job_key,now,now]);
    if (!claim.affectedRows) continue;
    const finish = async (state: string, reason: string) => { await pool.execute('UPDATE hymn_support_jobs SET state=?,reason=?,lease_token=NULL,lease_until=0,updated_at=? WHERE job_key=? AND lease_token=?', [state,reason,Date.now(),job.job_key,token]); };
    processed++;
    try {
      if (Number(job.created_at)<now-86400000) { await finish('human','expired_handoff'); continue; }
      const key = `support-ai:${job.job_key}`;
      // A crash after inserting the reply must recover the same outbox item, not generate another.
      const prior = await prisma.supportReply.findUnique({ where: { requestKey: key }, select: { id:true,status:true,kind:true } });
      if (prior) { if (prior.status==='QUEUED') await processSupportMail(prior.id); await finish(prior.kind==='assistant-handoff'?'human':'done','reply_recorded'); continue; }
      const ticket = await prisma.supportTicket.findUnique({ where: { id: job.ticket_id }, include: { user: { select: { status:true,email:true,role:true } }, replies: { orderBy: [{createdAt:'desc'},{id:'desc'}], take:1 } } });
      if (!ticket || !['OPEN','IN_PROGRESS'].includes(ticket.status) || ticket.updatedAt.toISOString()!==job.customer_version || ticket.user.status!=='ACTIVE') { await finish('skipped','ticket_changed'); continue; }
      const latest = ticket.replies[0], details = supportDetails(ticket.details);
      if (latest && !['customer-reply','customer-follow-up'].includes(latest.kind)) { await finish('skipped','already_answered'); continue; }
      const message = latest?.body || ticket.message;
      if (latest) { await finish('human','needs_team_review'); continue; }
      const needsHuman=supportRequiresHuman({ message, category: details.serviceKey || ticket.category, attached: Boolean(details.screenshotIds?.length), callback: Boolean(details.callbackRequestedAt) });
      const choice = needsHuman?null:await classifySupportQuestion(message);
      const handoff=!choice;
      const body = choice ? approvedSupportReply(choice.articleId)! : supportHandoffReply();
      const reply = await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM support_tickets WHERE id=${ticket.id} FOR UPDATE`;
        const current = await tx.supportTicket.findUnique({where:{id:ticket.id},select:{status:true,updatedAt:true,replies:{orderBy:[{createdAt:'desc'},{id:'desc'}],take:1,select:{id:true}}}});
        if (!current || !['OPEN','IN_PROGRESS'].includes(current.status) || current.updatedAt.toISOString()!==job.customer_version || current.replies[0]?.id!==latest?.id) return null;
        const { getPublicAppUrl } = await import('./public-app-url');
        const replyBody=body.replace(/Learn more: (\/\S+)/,`Learn more: ${getPublicAppUrl()}$1`);
        const result = await tx.supportReply.create({data:{ticketId:ticket.id,authorId:0,requestKey:key,kind:handoff?'assistant-handoff':'assistant',recipient:ticket.user.email,subject:`HYMN support #${ticket.id}`,body:replyBody}});
        await tx.auditLog.create({data:{actorType:'system',action:'support.assistant_reply_queued',entity:'support_ticket',entityId:String(ticket.id),metadata:{replyId:result.id,articleId:choice?.articleId||'handoff',mode:choice?.mode||'handoff'}}});
        return result;
      });
      if (reply) { await processSupportMail(reply.id); await finish(handoff?'human':'done',handoff?'needs_team_review':'reply_recorded'); }
      else await finish('skipped','ticket_changed');
    } catch {
      if (job.attempts >= 2) await finish('human','automation_unavailable');
      else await pool.execute(`UPDATE hymn_support_jobs SET state='pending',reason='retry_later',available_at=?,lease_until=0,updated_at=? WHERE job_key=? AND lease_token=?`, [Date.now()+300000,Date.now(),job.job_key,token]);
    }
  }
  // Retain counts/reasons briefly, never indefinitely accumulate telemetry or ticket IDs.
  await pool.execute("DELETE FROM hymn_support_jobs WHERE state IN ('done','human','skipped') AND updated_at<? LIMIT 1000",[Date.now()-30*86400000]);
  await pool.execute('DELETE FROM hymn_rate_limits WHERE expires_at<? LIMIT 1000',[Date.now()-86400000]);
  return { enabled:true, processed };
}
