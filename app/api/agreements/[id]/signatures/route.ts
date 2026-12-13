import { NextResponse } from 'next/server';
import { z } from 'zod';
import { agreementActor, ownedAgreement, agreementView } from '@/lib/agreement-studio-server';
import { inviteAgreementSigners, saveAgreementFields } from '@/lib/agreement-signature-server';
import { agreementFailure, agreementMutationGuard } from '@/lib/agreement-studio-http';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
  await agreementMutationGuard(request);const id=z.string().uuid().parse((await params).id),actor=await agreementActor();await ownedAgreement(id,actor);
  const body=z.object({parties:z.array(z.enum(['A','B'])).min(1).max(2),version:z.number().int().positive(),sendConfirmed:z.literal(true)}).strict().parse(await request.json());
  await inviteAgreementSigners(id,body.parties,body.version);
  return NextResponse.json({request:await agreementView(id,actor)});
}catch(error){return agreementFailure(error);}}

export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){try{
  await agreementMutationGuard(request);const id=z.string().uuid().parse((await params).id),actor=await agreementActor();await ownedAgreement(id,actor);
  const body=z.object({fields:z.unknown(),version:z.number().int().positive()}).strict().parse(await request.json());
  await saveAgreementFields(id,body.fields,body.version);
  return NextResponse.json({request:await agreementView(id,actor)},{headers:{'Cache-Control':'private, no-store'}});
}catch(error){return agreementFailure(error);}}
