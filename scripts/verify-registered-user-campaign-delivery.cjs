const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const ts=require('typescript');
async function scenario(interrupted){
const sent=[],updates=[];
const users=[{id:2,email:'allowed@example.test',status:'ACTIVE',role:'CUSTOMER'},{id:3,email:'optout@example.test',status:'ACTIVE',role:'CUSTOMER'},{id:4,email:'paused@example.test',status:'PAUSED',role:'CUSTOMER'}];
const db={user:{findMany:async({where})=>{assert.deepEqual(Array.from(where.id.in),[2,3,4]);return users;},count:async()=>0},newsletterSubscriber:{findFirst:async({where})=>where.email.equals==='optout@example.test'?{id:1}:null},teamOutreachSuppression:{findUnique:async()=>null},emailLog:{findUnique:async()=>interrupted?{status:'queued'}:null,count:async({where})=>where.status==='sent'?sent.length:0},newsletterCampaign:{update:async v=>updates.push(v)}};
const mocks={'server-only':{},'@/lib/prisma':{prisma:db},'@/lib/registered-user-campaign':{blackFridayCampaignEmail:()=>({html:'rendered',text:'rendered'})},'@/lib/email/send-transactional-email':{sendTransactionalEmail:async input=>{sent.push(input);return{status:'sent'}}}};
const output=ts.transpileModule(fs.readFileSync('lib/registered-user-campaign-delivery.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const sandbox={exports:{},require:name=>{assert.ok(name in mocks,name);return mocks[name]},Response,Date};vm.runInNewContext(output,sandbox);
const response=await sandbox.exports.deliverRegisteredUserCampaign({id:4,cursorId:0,subject:'Campaign',text:'Offer',ctaUrl:null},{kind:'registered_user_campaign_v1',theme:'black_friday_first_release',userIds:[2,3,4]});
if(interrupted){assert.equal(response.status,409);assert.equal(sent.length,0);assert.equal(updates.length,0);}else{const body=await response.json();assert.equal(sent.length,1);assert.equal(sent[0].to,'allowed@example.test');assert.equal(sent[0].eventKey,'newsletter:4:user:2');assert.equal(body.skipped,2);assert.equal(updates[0].data.cursorId,4);assert.equal(body.totalSent,1);}
}
(async()=>{await scenario(false);await scenario(true);console.log('PASS: registered audience only, inactive/opt-out suppression, durable cursor and interrupted-SMTP hold.');})().catch(e=>{console.error(e);process.exitCode=1});
