import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { agreementFailure } from '@/lib/agreement-studio-http';
export async function GET(){const admin=await requireAdminPermission('services.manage');if('error'in admin)return admin.error;try{const requests=await prisma.agreementStudioRequest.findMany({where:{paymentStatus:{in:['PAID','REFUNDED','REVIEW']}},orderBy:{updatedAt:'desc'},take:200,select:{id:true,plan:true,status:true,contactEmail:true,input:true,template:true,revisionUsed:true,callbackStatus:true,mailState:true,updatedAt:true,paymentStatus:true}});return NextResponse.json({requests},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return agreementFailure(error);}}
