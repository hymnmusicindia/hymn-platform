import { NextResponse } from "next/server";
import {
  getUnreadNotificationCount,
  listNotificationsByUser,
  markAllNotificationsRead,
  markNotificationRead,
  markSelectedNotificationsRead
} from "@/lib/db";
import { requireUser } from '@/lib/access';
import { prisma } from '@/lib/prisma';
import { isSameAppOrigin } from '@/lib/request-origin';
import { readJsonBody, RequestBodyError } from '@/lib/request-body';
const privateHeaders={'Cache-Control':'private, no-store'};
async function identity(){const result=await requireUser();if('error' in result){result.error.headers.set('Cache-Control','private, no-store');return result;}if(!await prisma.user.findFirst({where:{id:result.user.id,status:'ACTIVE'},select:{id:true}}))return {error:NextResponse.json({error:'Active account required.'},{status:403,headers:privateHeaders})};return {sub:result.user.id};}

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session=await identity();
  if ('error' in session) return session.error;

  const { searchParams } = new URL(request.url);
  if (searchParams.get("summary") === "1") {
    return NextResponse.json({ unreadCount: await getUnreadNotificationCount(session.sub) },{headers:privateHeaders});
  }
  const limit = Number(searchParams.get("limit") ?? 20);
  const [notifications, unreadCount] = await Promise.all([
    listNotificationsByUser(session.sub, Number.isFinite(limit) ? Math.max(1,Math.min(100,Math.floor(limit))) : 20),
    getUnreadNotificationCount(session.sub)
  ]);

  return NextResponse.json({ notifications, unreadCount },{headers:privateHeaders});
}

export async function POST(request: Request) {
  const session=await identity();
  if ('error' in session) return session.error;

  if(!isSameAppOrigin(request))return NextResponse.json({error:'Same-origin request required.'},{status:403,headers:privateHeaders});
  let body:Record<string,unknown>;
  try {const value=await readJsonBody(request,8000);if(!value||typeof value!=='object'||Array.isArray(value))throw Error();body=value as Record<string,unknown>;}catch(error){return NextResponse.json({error:'Invalid notification request.'},{status:error instanceof RequestBodyError?error.status:400,headers:privateHeaders});}
  const action = String(body.action || "");

  if(action==='mark-selected-read'){
    if(!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>100||body.ids.some(id=>!Number.isSafeInteger(id)||Number(id)<1||Number(id)>2147483647))return NextResponse.json({error:'Select up to 100 valid notifications.'},{status:400,headers:privateHeaders});
    const ids=[...new Set(body.ids as number[])],updated=await markSelectedNotificationsRead(session.sub,ids);
    return NextResponse.json({updated,notUpdated:ids.length-updated.length,unreadCount:await getUnreadNotificationCount(session.sub)},{headers:privateHeaders});
  }
  if (action === "mark-read") {
    const notificationId = Number(body.notificationId);
    if (!Number.isInteger(notificationId) || notificationId <= 0 || notificationId>2147483647) {
      return NextResponse.json({ error: "Valid notificationId is required." }, { status: 400, headers:privateHeaders });
    }

    const updated = await markNotificationRead(session.sub, notificationId);
    if (!updated) return NextResponse.json({ error: "Notification not found." }, { status: 404, headers:privateHeaders });

    const unreadCount = await getUnreadNotificationCount(session.sub);
    return NextResponse.json({ success: true, unreadCount },{headers:privateHeaders});
  }

  if (action === "mark-all-read") {
    await markAllNotificationsRead(session.sub);
    const unreadCount = await getUnreadNotificationCount(session.sub);
    return NextResponse.json({ success: true, unreadCount },{headers:privateHeaders});
  }

  return NextResponse.json({ error: "Invalid action." }, { status: 400, headers:privateHeaders });
}

export const PATCH = POST;

// vercel trigger
