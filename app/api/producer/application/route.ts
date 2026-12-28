import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { createProducerApplication, findLatestProducerApplicationByUser } from "@/lib/db";
import { producerApplicationSchema } from "@/lib/validation";

export async function GET() {
  const result = await requireUser();
  if ("error" in result) return result.error;

  const application = await findLatestProducerApplicationByUser(result.user.id);
  return NextResponse.json({ application });
}

export async function POST() {
 const result=await requireUser();
 if('error'in result)return result.error;
 return NextResponse.json({error:'Producer enrollment is self-service. Complete your storefront to start uploading beats.',href:'/producer-onboarding'},{status:410});
}
