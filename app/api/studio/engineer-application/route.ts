import { after, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { engineerApplicationSchema } from "@/lib/engineer-applications";
import { enrollStudioEngineer } from "@/lib/creator-enrollment";
import { emailLayout, emailText } from "@/lib/email/email-templates";
import { sendTransactionalEmail } from "@/lib/email/send-transactional-email";
import { getPublicAppUrl } from "@/lib/public-app-url";
import { isSameAppOrigin } from "@/lib/request-origin";

export async function POST(request: Request) {
 if(!isSameAppOrigin(request))return NextResponse.json({error:'Same-origin request required.'},{status:403});
 const session=await getSession();
 if(!session)return NextResponse.json({error:'Sign in to open your workspace.'},{status:401});
 const parsed=engineerApplicationSchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message||'Check your profile.'},{status:400});
 try {
  const result=await enrollStudioEngineer(session.sub,parsed.data);
  if(result.created)after(async()=>{
   const message={title:'Welcome to HYMN Studio',greeting:`Hi ${result.user.name},`,body:'Your engineer workspace is ready. Manage your service, availability and incoming projects. No manual application approval is required.',ctaLabel:'Open engineer workspace',ctaUrl:`${getPublicAppUrl()}/studio/engineer`};
   await sendTransactionalEmail({to:result.user.email,userId:result.user.id,subject:'Your HYMN Studio workspace is ready',template:'engineer_self_enrolled',eventKey:`studio:engineer-enrolled:${result.profileId}:email`,entityType:'engineer_profile',entityId:result.profileId,html:emailLayout(message),text:emailText(message)});
  });
  return NextResponse.json({success:true,profileId:result.profileId,href:'/studio/engineer'});
 }catch(error){console.error('ENGINEER_ENROLLMENT_FAILED',{userId:session.sub});return NextResponse.json({error:error instanceof Error&&/account must|merged/.test(error.message)?error.message:'Your workspace could not be opened. Please retry; an existing profile will be preserved.'},{status:409});}
}
