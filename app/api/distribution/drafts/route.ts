import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getFirstReleaseEligibility, FIRST_RELEASE_PROMOTION_CODE } from "@/lib/first-release-promotion";
import { firstReleaseAttribution } from "@/lib/first-release-flow";
import { draftTitleForSave } from "@/lib/draft-policy";
export async function POST(request: Request) {
  const user = await requireUser(); if ("error" in user) return user.error;
  const body = await request.json().catch(() => ({}));
  const title = draftTitleForSave(body.title);
  const wizardFormatIntent = body.wizardFormatIntent === "single" || body.wizardFormatIntent === "ep" || body.wizardFormatIntent === "album" ? body.wizardFormatIntent : null;
  const free = body.promotionCode === FIRST_RELEASE_PROMOTION_CODE && (await getFirstReleaseEligibility(user.user.id)).eligible;
  if (body.promotionCode === FIRST_RELEASE_PROMOTION_CODE && !free) return NextResponse.json({ code: "FIRST_RELEASE_OFFER_CHANGED", error: "The first-release offer is unavailable. Refresh this page to start your release with standard charges." }, { status: 409 });
  if (free && wizardFormatIntent && wizardFormatIntent !== "single") return NextResponse.json({ error: "The first-release offer covers one Single." }, { status: 400 });
  const missingFields = ["Artwork", "Audio", "Metadata", "Credits", "Legal Confirmation"];
  const release = await prisma.release.create({ data: { userId: user.user.id, title, artistName: user.user.name, genre: "", releaseDate: new Date(), status: "DRAFT", releaseType: "single", paymentStatus: "pending", draftCompletionPercent: 0, lastEditedAt: new Date(), missingFields, metadata: { draftCompletionPercent: 0, missingFields, lastEditedAt: new Date().toISOString(), ...(wizardFormatIntent ? { wizardFormatIntent } : {}), ...(free ? { promotionCode: FIRST_RELEASE_PROMOTION_CODE, campaignAttribution: firstReleaseAttribution(body.attribution ?? {}) } : {}) } }, select: { id: true, updatedAt: true } });
  return NextResponse.json({ draft: release }, { status: 201 });
}
