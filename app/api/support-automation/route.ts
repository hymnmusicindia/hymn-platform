import { requireSupportAccess } from '@/lib/support-access';
import { requireAdminPermission } from '@/lib/access';
import { operationsConfigured, operationsPool, operationsRows } from '@/lib/hostinger-operations';
import { isSameAppOrigin } from '@/lib/request-origin';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET() {
  const access=await requireSupportAccess(); if('error' in access)return access.error;
  if(!operationsConfigured())return Response.json({configured:false,enabled:false,aiConfigured:false,counts:[],recent:[]},{headers:{'Cache-Control':'private, no-store'}});
  try {
    const [settings,counts,recent]=await Promise.all([
      operationsRows<{value_json:string}>("SELECT value_json FROM hymn_operations_state WHERE state_key='support-automation'"),
      operationsRows<{state:string;count:number}>('SELECT state,COUNT(*) AS count FROM hymn_support_jobs GROUP BY state'),
      operationsRows<{ticket_id:number;state:string;reason:string|null;updated_at:number}>('SELECT ticket_id,state,reason,updated_at FROM hymn_support_jobs ORDER BY updated_at DESC LIMIT 8'),
    ]);
    return Response.json({configured:true,enabled:process.env.SUPPORT_AUTOMATION_ENABLED==='true'&&(!settings[0]||JSON.parse(settings[0].value_json).enabled!==false),aiConfigured:Boolean(process.env.GROQ_API_KEY),counts,recent},{headers:{'Cache-Control':'private, no-store'}});
  } catch { return Response.json({error:'Automation storage is unavailable. Tickets remain with the team.'},{status:503,headers:{'Cache-Control':'no-store'}}); }
}
export async function POST(request:Request) {
  if(!isSameAppOrigin(request))return Response.json({error:'Same-origin request required.'},{status:403});
  const access=await requireAdminPermission('services.manage'); if('error' in access)return access.error;
  if(Number(request.headers.get('content-length')||0)>512)return new Response(null,{status:413});
  const raw=await request.text();if(raw.length>512)return new Response(null,{status:413});
  const body=await Promise.resolve().then(()=>JSON.parse(raw||'{}')).catch(()=>null);if(!body||typeof body.enabled!=='boolean'||Object.keys(body).some(key=>key!=='enabled'))return Response.json({error:'Choose enabled or paused.'},{status:400});
  try {
    const value={enabled:body.enabled,updatedBy:'sub' in access?access.sub:'admin',updatedAt:new Date().toISOString()};
    await (await operationsPool()).execute(`INSERT INTO hymn_operations_state(state_key,value_json,updated_at) VALUES ('support-automation',?,?)
      ON DUPLICATE KEY UPDATE value_json=VALUES(value_json),updated_at=VALUES(updated_at)`,[JSON.stringify(value),Date.now()]);
    return Response.json({enabled:body.enabled},{headers:{'Cache-Control':'no-store'}});
  } catch {return Response.json({error:'Could not save automation settings.'},{status:503});}
}
