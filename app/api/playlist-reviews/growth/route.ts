import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { readPlaylistGrowth } from "@/lib/playlist-growth";

export async function GET(request: Request) {
  const access=await requireUser();if("error" in access)return access.error;
  const id=Number(new URL(request.url).searchParams.get("listingId"));
  if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:"Invalid playlist."},{status:400});
  try {
    const listing=await prisma.playlistReviewListing.findFirst({where:{id,OR:[{status:"APPROVED"},{ownerId:access.user.id}]},select:{id:true}});
    if(!listing)return NextResponse.json({error:"Playlist not found."},{status:404});
    return NextResponse.json(await readPlaylistGrowth(id),{headers:{"Cache-Control":"private, no-store"}});
  }catch{return NextResponse.json({error:"Playlist growth is temporarily unavailable."},{status:503});}
}
