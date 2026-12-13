import assert from 'node:assert/strict';
import { Prisma } from '@prisma/client';
import { workStationModule } from '../lib/team/work-station-policy';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { teamMutation, teamRead, teamWrite } from '../lib/team/service';
import {savePersonalCallPlan,syncPersonalCallPlans} from '../lib/team/personal-call-plan';
import {employeeCallSlot} from '../lib/team/availability';
import {indiaWorkday} from '../lib/team/daily-work';
import { syncWorkStationTickets, recoverWorkStationCoverage } from '../lib/team/work-station';
import { activitySeconds, workActivity } from '../lib/team/work-station-policy';
import { processTeamOutreachEmail } from '../lib/team/outreach-email';
import type { Actor } from '../lib/team/policy';
async function main() {
    assert.equal(process.env.DATABASE_URL, 'postgresql://fixture:fixture@127.0.0.1:55473/acquisition_fixture');
    const ws = await prisma.teamWorkspace.create({ data: { name: 'Work-station fixture', clientCardsImportedAt: new Date() } });
    async function member(name: string, permissions: string[], owner = false) { const role = await prisma.teamRole.create({ data: { workspaceId: ws.id, name, permissions, owner } }); const user = await prisma.user.create({ data: { name, email: `${randomUUID()}@station.fixture.invalid`, googleId: randomUUID() } }); return prisma.teamMember.create({ data: { workspaceId: ws.id, userId: user.id, roleId: role.id, jobTitle: 'Call representative' }, include: { role: true } }); }
    const perms = ['tasks.update', 'tasks.create', 'tasks.complete', 'crm.outreach.manage', 'crm.prospects.view', 'support.reply', 'calendar.manage'];
    const rep = await member('Kira', perms), other = await member('Other', perms), boss = await member('Aditya', [], true), viewer = await member('Viewer', []);
    const client = await prisma.teamClient.create({ data: { workspaceId: ws.id, ownerId: rep.id, name: 'Customer', phone: '+919876543210', email: 'customer@station.fixture.invalid', notes: 'PRIVATE CONTACT NOTE' } });
    const draft = { notes: 'Discussed the release requirements and next steps.', needs: 'Distribution', commitments: 'Send checklist', nextAction: 'Follow up tomorrow', services: ['DISTRIBUTION'], checklist: [] };
    const emptyDraft = { notes: '', needs: '', commitments: '', nextAction: '', services: [], checklist: [] };
    const task = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, clientId: client.id, title: 'Call customer', dueAt: new Date(), followUpContext: { kind: 'CALL' } } });
    async function detail(id: string, a: Actor = rep) { return teamRead(a, 'workstation-activity', new URLSearchParams({ id })); }
    async function write(resource: string, id: string, extra: Record<string, unknown> = {}, a: Actor = rep) { const d = await detail(id, a); return teamMutation(a, resource, { id, activityId: d.activity!.id, version: d.task.version, draft, ...extra }); }
    const key = randomUUID();
    const start = await teamMutation(rep, 'workstation-start', { taskId: task.id, requestKey: key });
    assert.equal(start.id, task.id);
    const mobileDetail = await teamRead(rep, 'workstation-activity', new URLSearchParams({ id: task.id, view: 'mobile' }));
    assert.equal(mobileDetail.task.id, task.id);
    assert.equal(mobileDetail.task.version, (await detail(task.id)).task.version);
    assert.equal(mobileDetail.activity!.status, 'RUNNING');
    assert.equal(mobileDetail.client?.id,client.id);
    assert.equal(mobileDetail.client?.phone,client.phone);
    assert.equal(mobileDetail.ticket, null);
    assert.deepEqual(mobileDetail.history, []);
    assert.ok(!JSON.stringify(mobileDetail).includes('PRIVATE CONTACT NOTE'));
    await assert.rejects(teamRead(other, 'workstation-activity', new URLSearchParams({ id: task.id, view: 'mobile' })), /unavailable|not found/i);
    await assert.rejects(teamRead(viewer, 'workstation-activity', new URLSearchParams({ id: task.id, view: 'mobile' })), /permission|not found/i);
    const mobileQueue = await teamRead(rep, 'workstation', new URLSearchParams({ view: 'mobile' }));
    assert.ok(mobileQueue.items.some(item => item.id === task.id));
    assert.ok(mobileQueue.items.every(item => item.ownerId === rep.id));
    assert.equal(mobileQueue.hasMore, false);
    assert.ok(!('counts' in mobileQueue));
    assert.ok(!('total' in mobileQueue));
    if (process.argv.includes('--mobile-only')) {
        console.log('PASS Mobile workstation reads: activity/version parity, active state, privacy, task scope, denied access, lean queue response.');
        return;
    }
    await assert.rejects(teamMutation(viewer, 'workstation-start', { taskId: task.id, requestKey: randomUUID() }), /permission/);
    assert.ok(!JSON.stringify(await detail(task.id)).includes('PRIVATE CONTACT NOTE'));
    await assert.rejects(detail(task.id, other), /unavailable|not found/i);
    const customerMail = { id: task.id, activityId: (await detail(task.id)).activity!.id, requestKey: randomUUID(), kind: 'distribution', recipient: client.email, subject: 'Your release checklist from HYMN', body: 'Please prepare your final audio, artwork and track credits.', reviewed: true };
    const customerJob = await teamMutation(rep, 'workstation-email', customerMail);
    assert.equal(customerJob.status, 'QUEUED');
    assert.equal(customerJob.channel, 'outreach');
    assert.equal((await teamMutation(rep, 'workstation-email', customerMail)).id, customerJob.id);
    await assert.rejects(teamMutation(rep, 'workstation-email', { ...customerMail, body: 'A different message using the same request key.' }), /request changed/);
    await assert.rejects(teamMutation(rep, 'workstation-email', { ...customerMail, recipient: 'wrong@fixture.invalid' }), /email changed/);
    await assert.rejects(teamMutation(rep, 'workstation-email', { ...customerMail, reviewed: false }));
    await assert.rejects(teamMutation(other, 'workstation-email', customerMail), /permission|not found|active activity/i);
    let delivered = 0;
    const fakeDelivery = async (message: { html: string; text: string; to: string }) => {
        delivered++;
        assert.equal(message.to, client.email);
        assert.match(message.html, /hymn-music-logo-white\.png/);
        assert.match(message.html, /stop HYMN team outreach emails/);
        assert.match(message.text, /Kira here, Call representative at HYMN Music/);
        return { status: 'sent' as const };
    };
    await Promise.all([processTeamOutreachEmail(customerJob.id, 1, fakeDelivery), processTeamOutreachEmail(customerJob.id, 1, fakeDelivery)]);
    assert.equal(delivered, 1);
    await prisma.teamClient.update({ where: { id: client.id }, data: { status: 'DO_NOT_CONTACT' } });
    assert.equal((await teamMutation(rep, 'workstation-email', { ...customerMail, requestKey: randomUUID() })).status, 'SKIPPED');
    await prisma.teamClient.update({ where: { id: client.id }, data: { status: 'ACTIVE' } });
    assert.equal((await detail(task.id)).activity!.status, 'RUNNING');
    const competing = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: other.id, creatorId: boss.id, clientId: client.id, title: 'Same customer' } });
    await assert.rejects(teamMutation(other, 'workstation-start', { taskId: competing.id, requestKey: randomUUID() }), /teammate.*already/);
    const stale = await detail(task.id);
    const savedMobile=await write('workstation-save', task.id);
    assert.equal(savedMobile.taskVersion,(await detail(task.id)).task.version);
    assert.equal(savedMobile.activity?.notes,draft.notes);
    await assert.rejects(teamMutation(rep, 'workstation-save', { id: task.id, activityId: stale.activity!.id, version: stale.task.version, draft }), /changed/);
    assert.equal((await detail(task.id)).activity!.notes, draft.notes);
    await write('workstation-pause', task.id);
    assert.equal((await detail(task.id)).activity!.status, 'PAUSED');
    await teamMutation(other, 'workstation-start', { taskId: competing.id, requestKey: randomUUID() });
    await assert.rejects(write('workstation-resume', task.id), /Another activity/);
    await write('workstation-pause', competing.id, {}, other);
    await write('workstation-resume', task.id);
    await assert.rejects(teamMutation(rep, 'task-update', { id: task.id, version: (await detail(task.id)).task.version, status: 'COMPLETED' }), /release.*activity/);
    // Three real attempts schedule twice, then surface a supervisor exception. No SMTP invoked.
    for (let attempt = 1; attempt <= 3; attempt++) {
        if (attempt > 1)
            await teamMutation(rep, 'workstation-start', { taskId: task.id, requestKey: randomUUID() });
        const finished = await write('workstation-finish', task.id, { outcome: 'NO_ANSWER', draft: emptyDraft });
        assert.equal(finished.status, attempt === 3 ? 'BLOCKED' : 'TODO');
        assert.equal((await detail(task.id)).activity!.notes, 'Call not answered.');
        assert.equal((await detail(task.id)).activity!.needs, '');
        if (attempt < 3)
            assert.ok(finished.nextAt);
    }
    assert.equal(await prisma.teamOutreachEmail.count({ where: { clientId: client.id, template: 'activity-missed-call' } }), 1);
    assert.equal(await prisma.teamAudit.count({ where: { entityId: client.id, action: 'contact.call_report' } }), 3);
    // Retry after two hours permits another truthful message for a separate attempt.
    await prisma.teamAudit.updateMany({ where: { entityId: client.id, action: 'workstation.missed_email' }, data: { createdAt: new Date(Date.now() - 7200001) } });
    const retry = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, clientId: client.id, title: 'Later customer call', followUpContext: { kind: 'CALL' } } });
    await teamMutation(rep, 'workstation-start', { taskId: retry.id, requestKey: randomUUID() });
    await write('workstation-finish', retry.id, { outcome: 'NO_ANSWER' });
    assert.equal(await prisma.teamOutreachEmail.count({ where: { clientId: client.id, template: 'activity-missed-call' } }), 2);
    const wrongNumber = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, clientId: client.id, title: 'Verify customer number', followUpContext: { kind: 'CALL' } } });
    await teamMutation(rep, 'workstation-start', { taskId: wrongNumber.id, requestKey: randomUUID() });
    const requestedSlot = await teamWrite(rep, (tx, a) => employeeCallSlot(tx, a.workspaceId, a.id, new Date(Date.now() + 2 * 86400000), undefined, wrongNumber.id));
    assert.ok(requestedSlot);
    const wrongFinished = await write('workstation-finish', wrongNumber.id, { outcome: 'WRONG_NUMBER', nextAt: requestedSlot!.toISOString(), draft: emptyDraft });
    assert.equal(wrongFinished.status, 'TODO');
    assert.match((await detail(wrongNumber.id)).task.blocker, /Verify or correct/);
    assert.equal((await detail(wrongNumber.id)).activity!.notes, 'Wrong number reported; verify contact details before retrying.');
    const customer = await prisma.user.create({ data: { name: 'Ticket customer', email: 'ticket@station.fixture.invalid', googleId: randomUUID() } });
    const ticket = await prisma.supportTicket.create({ data: { userId: customer.id, subject: 'Need help with release', message: 'Please call me about my release.', details: { callbackRequestedAt: new Date().toISOString(), callbackStatus: 'REQUESTED' } } });
    const ticketTask = await teamMutation(rep, 'workstation-start', { ticketId: ticket.id, requestKey: randomUUID() });
    await assert.rejects(write('workstation-finish', ticketTask.id, { outcome: 'NO_ANSWER' }), /usable phone/);
    const d = await detail(ticketTask.id);
    const mail = { id: ticketTask.id, activityId: d.activity!.id, requestKey: randomUUID(), kind: 'phone-request', subject: 'Your HYMN callback', body: 'Please reply with your phone number including country code.', reviewed: true };
    const job = await teamMutation(rep, 'workstation-email', mail);
    assert.equal(job.status, 'QUEUED');
    assert.equal((await teamMutation(rep, 'workstation-email', mail)).id, job.id);
    await assert.rejects(teamMutation(rep, 'workstation-email', { ...mail, body: 'Different message for the same request key.' }), /request changed/);
    assert.equal((await prisma.supportReply.findUniqueOrThrow({ where: { id: job.id } })).authorId, rep.userId);
    await write('workstation-finish', ticketTask.id, { outcome: 'COMPLETED', closeTicket: true });
    assert.equal((await prisma.supportTicket.findUniqueOrThrow({ where: { id: ticket.id } })).status, 'CLOSED');
    // Generic completion keeps checklist, recurrence and independent-review rules.
    const general = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, title: 'Recurring task', recurrenceDays: 7, checklist: [{ text: 'Verify facts', done: true }] } });
    await prisma.teamCalendarEvent.create({data:{workspaceId:ws.id,creatorId:boss.id,assigneeId:rep.id,clientId:client.id,followUpTaskId:general.id,title:'Recurring task',kind:'FOLLOW_UP',startsAt:new Date(Date.now()+86400000)}});
    await teamMutation(rep, 'workstation-start', { taskId: general.id, requestKey: randomUUID() });
    assert.deepEqual((await detail(general.id)).activity!.checklist, [true]);
    const gd = { ...draft, checklist: [true] };
    const g = await detail(general.id);
    await teamMutation(rep, 'workstation-finish', { id: general.id, activityId: g.activity!.id, version: g.task.version, draft: gd, outcome: 'COMPLETED' });
    assert.equal(await prisma.teamTask.count({ where: { eventKey: `${general.id}:recurrence` } }), 1);
    assert.equal((await prisma.teamCalendarEvent.findUniqueOrThrow({where:{followUpTaskId:general.id}})).status,'COMPLETED');
    const review = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, title: 'Review task', approvalRequired: true } });
    await teamMutation(rep, 'workstation-start', { taskId: review.id, requestKey: randomUUID() });
    assert.equal((await write('workstation-finish', review.id, { outcome: 'COMPLETED' })).status, 'IN_REVIEW');
    const abandoned = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, title: 'Abandoned session' } });
    await teamMutation(rep, 'workstation-start', { taskId: abandoned.id, requestKey: randomUUID() });
    await write('workstation-save', abandoned.id);
    await teamMutation(boss, 'workstation-release', { id: abandoned.id, version: (await detail(abandoned.id)).task.version, reason: 'Representative lost access; preserving work.' });
    assert.equal((await detail(abandoned.id)).activity!.status, 'FINISHED');
    assert.equal(await prisma.teamAudit.count({ where: { entityId: abandoned.id, action: 'workstation.released' } }), 1);
    const paused = { ...workActivity((await prisma.teamTask.findUniqueOrThrow({ where: { id: abandoned.id } })).followUpContext)!, startedAt: '2026-10-31T00:00:00Z', pausedAt: '2026-10-31T00:01:00Z', endedAt: '2026-10-31T00:10:00Z', pausedMs: 0 };
    assert.equal(activitySeconds(paused), 60);
    const intake = await prisma.supportTicket.create({ data: { userId: customer.id, subject: 'A new support request', message: 'Need distribution help.' } });
    await teamWrite(boss, (tx, a) => syncWorkStationTickets(tx, a));
    await teamWrite(boss, (tx, a) => syncWorkStationTickets(tx, a));
    assert.equal(await prisma.teamTask.count({ where: { workspaceId: ws.id, recordType: 'support', recordId: intake.id } }), 1);
    const prospect = await prisma.teamProspect.create({ data: { workspaceId: ws.id, ownerId: rep.id, clientId: client.id, name: client.name, email: client.email, phone: client.phone, sourceUrl: 'https://station.fixture.invalid/contact', evidence:'Customer requested contact', score:{}, identityKey:randomUUID(), verified: true, contactEligibility: 'CONSENTED', stage: 'READY_TO_CONTACT' } });
    const crm = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, title: 'First CRM contact', eventKey: `${prospect.id}:call` } });
    await teamMutation(rep, 'workstation-start', { taskId: crm.id, requestKey: randomUUID() });
    assert.equal((await detail(crm.id)).activity!.kind, 'CALL');
    await write('workstation-finish', crm.id, { outcome: 'COMPLETED' });
    assert.equal(await prisma.teamOutreach.count({ where: { prospectId: prospect.id, actorId: rep.id, kind: 'CONTACT' } }), 1);
    assert.equal((await prisma.teamProspect.findUniqueOrThrow({ where: { id: prospect.id } })).stage, 'CONTACTED');
    const coverage = await prisma.teamTask.create({ data: { workspaceId: ws.id, ownerId: rep.id, creatorId: boss.id, clientId: client.id, title: 'No coverage call', followUpContext: { kind: 'CALL' } } });
    await teamMutation(rep, 'workstation-start', { taskId: coverage.id, requestKey: randomUUID() });
    await prisma.teamMember.update({ where: { id: rep.id }, data: { availability: 'UNAVAILABLE' } });
    assert.equal((await write('workstation-finish', coverage.id, { outcome: 'NO_ANSWER' })).status, 'BLOCKED');
    await prisma.teamMember.update({ where: { id: rep.id }, data: { availability: 'AVAILABLE' } });
    await teamWrite(boss, (tx, a) => recoverWorkStationCoverage(tx, a));
    assert.equal((await detail(coverage.id)).task.status, 'TODO');
    assert.equal((await detail(task.id)).task.status, 'BLOCKED', 'Three-attempt cap cannot be auto-reopened by coverage repair');
    const legacyTicket=await prisma.supportTicket.create({data:{userId:customer.id,subject:'Existing sales enquiry',message:'Please help with distribution.'}});
    const customerCard=(await detail(ticketTask.id)).client!;
    await prisma.teamClient.update({where:{id:customerCard.id},data:{phone:'+919876541234'}});
    const legacy=await prisma.teamTask.create({data:{workspaceId:ws.id,ownerId:rep.id,creatorId:boss.id,clientId:customerCard.id,title:'Legacy enquiry',eventKey:`support-call:legacy:${randomUUID()}`,followUpContext:{kind:'ENQUIRY',source:`ticket:${legacyTicket.id}`,referenceId:String(legacyTicket.id)}}});
    const opened=await teamMutation(rep,'workstation-start',{ticketId:legacyTicket.id,requestKey:randomUUID()});assert.equal(opened.id,legacy.id);
    assert.equal((await detail(legacy.id)).ticket!.id,legacyTicket.id);
    await write('workstation-finish',legacy.id,{outcome:'COMPLETED',closeTicket:true});
    assert.equal(await teamWrite(boss,(tx,a)=>employeeCallSlot(tx,a.workspaceId,a.id,new Date())),null,'Owners remain excluded until explicit opt-in');
    await assert.rejects(teamWrite(rep,(tx,a)=>savePersonalCallPlan(tx,a,{enabled:true,dailyLimit:4})),/owner access/);
    const planNow=new Date('2026-11-09T04:30:00.000Z');
    for(let i=0;i<6;i++){const c=await prisma.teamClient.create({data:{workspaceId:ws.id,ownerId:other.id,name:`Personal plan customer ${i}`,phone:`+91987777000${i}`}});await prisma.teamTask.create({data:{workspaceId:ws.id,ownerId:other.id,creatorId:boss.id,clientId:c.id,title:`Friendly introduction ${i}`,eventKey:`support-call:personal-fixture:${i}`,dueAt:new Date(planNow.getTime()-86400000),followUpContext:{kind:'FRIENDLY_INTRO',callPhone:c.phone,pinnedAssignee:true}}});}
    await teamWrite(boss,(tx,a)=>savePersonalCallPlan(tx,a,{enabled:true,dailyLimit:4}));
    assert.equal((await teamWrite(boss,(tx,a)=>syncPersonalCallPlans(tx,a,planNow))).assigned,4);
    assert.equal((await teamWrite(boss,(tx,a)=>syncPersonalCallPlans(tx,a,planNow))).assigned,0);
    const personal=await prisma.teamTask.findMany({where:{workspaceId:ws.id,ownerId:boss.id,followUpContext:{path:['personalCallPlan'],equals:true}},orderBy:{dueAt:'asc'}});assert.equal(personal.length,4);
    const scheduledDay=indiaWorkday(personal[0].dueAt!).day;assert.ok(personal.every(t=>indiaWorkday(t.dueAt!).day===scheduledDay));
    const extraSlot=await teamWrite(boss,(tx,a)=>employeeCallSlot(tx,a.workspaceId,a.id,personal[0].dueAt!));assert.ok(extraSlot&&indiaWorkday(extraSlot).day!==scheduledDay,'Daily call cap applies to future retries too');
    const privateProject=await prisma.teamProject.create({data:{workspaceId:ws.id,title:'Private project',department:'Internal',memberIds:[other.id]}});
    const ownedPrivate=await prisma.teamTask.create({data:{workspaceId:ws.id,projectId:privateProject.id,ownerId:rep.id,creatorId:boss.id,title:'Owned task in another private project'}});
    await teamMutation(rep,'workstation-start',{taskId:ownedPrivate.id,requestKey:randomUUID()});
    const ownedPrivateActivity=await teamRead(rep,'workstation-activity',new URLSearchParams({id:ownedPrivate.id,team:'1'}));
    assert.equal(ownedPrivateActivity.task.id,ownedPrivate.id,'Shared-detail mode must preserve the owner’s private-project task access');
    assert.equal(ownedPrivateActivity.activity?.status,'RUNNING','A started private-project activity must open after its start succeeds');
    await write('workstation-finish',ownedPrivate.id,{outcome:'COMPLETED'});
    await teamMutation(boss,'workstation-start',{taskId:personal[0].id,requestKey:randomUUID()});await write('workstation-finish',personal[0].id,{outcome:'COMPLETED'},boss);
    assert.equal((await teamWrite(boss,(tx,a)=>syncPersonalCallPlans(tx,a,personal[0].dueAt!))).assigned,0,'Completing a call must not refill beyond four for the scheduled day');
    const shared=await prisma.teamTask.create({data:{workspaceId:ws.id,ownerId:other.id,creatorId:boss.id,clientId:client.id,title:'Shared customer follow-through',followUpContext:{kind:'TASK'}}});
    const teamQueue=await teamRead(rep,'workstation',new URLSearchParams({team:'1',bucket:'assigned',q:'Shared customer'}));
    assert(teamQueue.items.some(t=>t.id===shared.id));
    const hidden=await prisma.teamTask.create({data:{workspaceId:ws.id,projectId:privateProject.id,ownerId:other.id,creatorId:boss.id,title:'Shared customer private'}});
    assert(!(await teamRead(rep,'workstation',new URLSearchParams({team:'1',bucket:'assigned',q:'Shared customer'}))).items.some(t=>t.id===hidden.id),'Search must not replace private-project scope');
    await assert.rejects(teamRead(rep,'workstation-activity',new URLSearchParams({id:hidden.id,team:'1'})),/not found/);
    const restricted=await prisma.teamTask.create({data:{workspaceId:ws.id,ownerId:other.id,creatorId:boss.id,title:'Shared customer creator approval',eventKey:'auto-source:producer:987654'}});
    assert(!(await teamRead(rep,'workstation',new URLSearchParams({team:'1',bucket:'assigned',q:'Shared customer'}))).items.some(t=>t.id===restricted.id));
    await assert.rejects(teamMutation(rep,'workstation-claim',{id:restricted.id,version:restricted.version}),/unavailable/);
    await assert.rejects(teamMutation(rep,'workstation-claim',{id:competing.id,version:(await detail(competing.id,other)).task.version}),/reserved|active/);
    await assert.rejects(teamMutation(other,'workstation-claim',{id:task.id,version:(await detail(task.id)).task.version}),/reserved|active/);
    await assert.rejects(teamMutation(rep,'workstation-claim',{id:shared.id,version:shared.version+1}),/changed/);
    await teamMutation(rep,'workstation-claim',{id:shared.id,version:shared.version});
    assert.equal((await prisma.teamTask.findUniqueOrThrow({where:{id:shared.id}})).ownerId,rep.id);
    await assert.rejects(teamMutation(other,'workstation-claim',{id:shared.id,version:shared.version}),/changed/);
    const beforeReports=await prisma.teamAudit.count({where:{entityId:client.id,action:'contact.call_report'}});
    const blocked=await detail(task.id);const oldActivity=blocked.activity!.id;
    const reopen={id:task.id,version:blocked.task.version,customerReturned:true,reason:'Customer returned the earlier missed call.'};
    await assert.rejects(teamMutation(rep,'workstation-reopen',{...reopen,customerReturned:false}));
    await teamMutation(rep,'workstation-reopen',reopen);
    const restarted=await detail(task.id);assert.equal(restarted.activity!.status,'RUNNING');assert.notEqual(restarted.activity!.id,oldActivity);
    assert.equal(await prisma.teamAudit.count({where:{entityId:client.id,action:'contact.call_report'}}),beforeReports,'Reopen preserves old attempts and does not fabricate a new report');
    await assert.rejects(teamMutation(rep,'workstation-reopen',reopen),/changed/);
    await write('workstation-finish',task.id,{outcome:'COMPLETED'});
    assert.equal(await prisma.teamAudit.count({where:{entityId:client.id,action:'contact.call_report'}}),beforeReports+1);
    const handoffClient=await prisma.teamClient.create({data:{workspaceId:ws.id,ownerId:other.id,name:'Shared calling lead',phone:'+919877776666'}});
    const handoffProspect=await prisma.teamProspect.create({data:{workspaceId:ws.id,ownerId:other.id,clientId:handoffClient.id,name:'Shared calling lead',phone:handoffClient.phone,verified:true,contactEligibility:'LEGITIMATE_INTEREST',identityKey:randomUUID(),score:{},sourceUrl:'https://fixture.invalid/source',evidence:'Customer requested help'}});
    const handoff=await prisma.teamTask.create({data:{workspaceId:ws.id,ownerId:other.id,creatorId:boss.id,clientId:handoffClient.id,title:'Shared CRM call',eventKey:`${handoffProspect.id}:call`}});
    await teamMutation(rep,'workstation-claim',{id:handoff.id,version:handoff.version});
    assert.equal((await prisma.teamProspect.findUniqueOrThrow({where:{id:handoffProspect.id}})).ownerId,rep.id,'Operational source assignment follows voluntary handoff');
    const splitPrefix = 'Queue split fixture';
    const rows = [
      {name:'SQL null', context:Prisma.DbNull, call:false},
      {name:'JSON null', context:Prisma.JsonNull, call:false},
      {name:'Missing kind', context:{}, call:false},
      {name:'Null kind', context:{kind:null}, call:false},
      {name:'Research', context:{kind:'TASK'}, call:false},
      {name:'QC', context:{kind:'QC'}, call:false},
      {name:'Support', context:{kind:'SUPPORT'}, call:false},
      {name:'Manual call', context:{kind:'CALL'}, call:true},
      {name:'Support callback', context:{kind:'SUPPORT_CALLBACK'}, call:true},
      {name:'Introduction', context:{kind:'FRIENDLY_INTRO'}, call:true},
      {name:'Legacy callback', context:{}, eventKey:'support-call:split-fixture', call:true},
      {name:'Legacy CRM', context:{kind:'TASK'}, eventKey:'split-fixture:call', call:true}
    ];
    const splitRows=[];
    for(const row of rows) splitRows.push({...row,task:await prisma.teamTask.create({data:{workspaceId:ws.id,creatorId:boss.id,ownerId:rep.id,title:`${splitPrefix}: ${row.name}`,eventKey:row.eventKey,followUpContext:row.context}})});
    for(const workType of ['calls','tasks'] as const){
      const result=await teamRead(rep,'workstation',new URLSearchParams({workType,bucket:'assigned',q:splitPrefix}));
      const expected=splitRows.filter(row=>row.call===(workType==='calls')).map(row=>row.task.id).sort();
      assert.deepEqual(result.items.map((row:{id:string})=>row.id).sort(),expected,`${workType} are partitioned before pagination, including null metadata`);
      assert.equal(result.total,expected.length);
      assert.equal(result.counts.reduce((sum:number,row:{_count:number})=>sum+row._count,0),expected.length,'Counts use the same queue and search scope');
      const mobile=await teamRead(rep,'workstation',new URLSearchParams({workType,bucket:'assigned',q:splitPrefix,view:'mobile'}));
      assert.deepEqual(mobile.items.map((row:{id:string})=>row.id).sort(),expected,'Native queue uses the same partition');
    }
    assert.equal(workStationModule('customer-calls'),'customer-calls');
    assert.equal(workStationModule('calls'),'customer-calls');
    assert.equal(workStationModule('tasks'),'work-station');
    assert.equal(workStationModule('release-qc'),'work-station');
    console.log('PASS separate calls/tasks: disjoint exhaustive queues, legacy markers, null metadata, search totals, mobile parity and route aliases.');
    console.log('PASS Work-station: shared assignments, private-project search isolation, stale claims, customer-return reopening, immutable attempts, permissions, concurrency, retry limits and support workflow. No customer mail sent.');
}
main().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
