import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma';
import { processSupportMail } from '../lib/support';
import { supportChatTickets } from '../lib/support-chat';

async function main(){
 assert.match(process.env.DATABASE_URL||'',/@127\.0\.0\.1:55479\/conversion_fixture$/,'Only use the disposable conversion fixture.');
 process.env.EMAIL_ENABLED='true';process.env.SMTP_USER='fixture@example.invalid';process.env.SMTP_APP_PASSWORD='fixture-not-a-real-password';process.env.NEXT_PUBLIC_APP_URL='https://hymn.fixture';
 const user=await prisma.user.create({data:{name:'Assistant mail fixture',email:`assistant-${randomUUID()}@example.invalid`,googleId:randomUUID(),role:'CUSTOMER'}});
 const ticket=await prisma.supportTicket.create({data:{userId:user.id,subject:'A general question',message:'What is an ISRC?'}});
 const makeReply=()=>prisma.supportReply.create({data:{ticketId:ticket.id,requestKey:randomUUID(),authorId:0,kind:'assistant',recipient:user.email,subject:'HYMN support',body:'HYMN support assistant\n\nAn approved answer. Reply in your ticket for help.'}});
 try{
  const reply=await makeReply();const visible=await supportChatTickets(user.id);assert.equal(visible.tickets[0].replies[0].id,reply.id,'The in-app answer must be visible before SMTP delivery.');
  let sent=0;const deliver=async(input:{to:string;text:string})=>{sent++;assert.equal(input.to,user.email);assert.match(input.text,/HYMN support assistant/);return {status:'sent' as const};};
  await Promise.all([processSupportMail(reply.id,deliver),processSupportMail(reply.id,deliver)]);assert.equal(sent,1);assert.equal((await prisma.supportReply.findUniqueOrThrow({where:{id:reply.id}})).status,'SENT');
  await processSupportMail(reply.id,deliver);assert.equal(sent,1,'Confirmed delivery cannot be repeated.');
  const closed=await makeReply();await prisma.supportTicket.update({where:{id:ticket.id},data:{status:'CLOSED'}});await processSupportMail(closed.id,deliver);assert.equal(sent,1);assert.equal((await prisma.supportReply.findUniqueOrThrow({where:{id:closed.id}})).status,'CANCELLED');
  await prisma.supportTicket.update({where:{id:ticket.id},data:{status:'OPEN'}});const changed=await makeReply();await prisma.supportReply.create({data:{ticketId:ticket.id,requestKey:randomUUID(),authorId:user.id,kind:'customer-reply',recipient:'',subject:ticket.subject,body:'Please connect me to the team.',status:'RECEIVED',createdAt:new Date(Date.now()+1000)}});await processSupportMail(changed.id,deliver);assert.equal((await prisma.supportReply.findUniqueOrThrow({where:{id:changed.id}})).status,'CANCELLED');assert.equal(sent,1);
  console.log('PASS real PostgreSQL support outbox: assistant visible in chat before email, competing claims send once, confirmed delivery is not repeated, closed/changed conversations cancel pending automated email. No real email sent.');
 }finally{await prisma.supportTicket.delete({where:{id:ticket.id}});await prisma.notification.deleteMany({where:{userId:user.id}});await prisma.user.delete({where:{id:user.id}});}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
