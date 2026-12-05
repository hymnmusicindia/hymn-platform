import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { getFirstReleaseEligibility, isFirstReleaseOfferAvailable, trackFirstReleaseEvent } from "@/lib/first-release-promotion";
import { consumeRateLimit, requestIdentity } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
  const session = await getSession();
  const rawReleaseId = new URL(request.url).searchParams.get("releaseId");
  const releaseId = rawReleaseId === null ? undefined : Number(rawReleaseId);
  if (rawReleaseId !== null && (!/^\d+$/.test(rawReleaseId) || !Number.isSafeInteger(releaseId) || releaseId! <= 0)) return NextResponse.json({ error: "Choose a valid release." }, { status: 400, headers });
  if (releaseId !== undefined) {
    if (!session) return NextResponse.json({ eligible: false, error: "Sign in to check this release." }, { status: 401, headers });
    if (!await prisma.release.findFirst({ where: { id: releaseId, userId: session.sub }, select: { id: true } })) return NextResponse.json({ eligible: false, error: "Release not found." }, { status: 404, headers });
  }
  if (!session) return NextResponse.json({ authenticated: false, eligible: false, reason: await isFirstReleaseOfferAvailable() ? "authentication_required" : "promotion_inactive" }, { headers: { "Cache-Control": "private, no-store" } });
  return NextResponse.json({ authenticated: true, ...(await getFirstReleaseEligibility(session.sub, releaseId)) }, { headers });
  } catch {
    return NextResponse.json({ eligible: false, code: "PROMOTION_STATUS_UNAVAILABLE", error: "We could not check the offer. Please try again before continuing." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  const rate = await consumeRateLimit({ scope: "first-release.events", identity: requestIdentity(request), limit: 90, windowSeconds: 60 });
  if (!rate.allowed) return NextResponse.json({ error: "Please try again later." }, { status: 429 });
  const session = await getSession();
  const body = await request.json().catch(() => ({}));
  const allowedEvents = new Set([
    "landing_view", "release_for_free_clicked", "login_started", "audio_uploaded", "artwork_uploaded", "metadata_completed", "review_reached", "dashboard_entered",
    "first_release_page_viewed", "first_release_primary_cta_clicked", "first_release_auth_started", "first_release_auth_completed", "first_release_started", "first_release_resumed", "first_release_submitted", "first_release_offer_already_used", "first_release_plan_cta_clicked",
    "first_release_envelope_impression", "first_release_envelope_hovered", "first_release_envelope_open_started", "first_release_envelope_open_completed", "first_release_pass_revealed", "first_release_pass_cta_clicked",
    "first_release_reveal_impression", "first_release_envelope_idle_prompt_shown", "first_release_seal_broken", "first_release_reward_cta_shown", "first_release_reward_cta_clicked",
  ]);
  const event = String(body.event || "");
  if (!allowedEvents.has(event)) return NextResponse.json({ error: "Unsupported event." }, { status: 400 });
  const attribution = Object.fromEntries(["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].map((key) => [key, typeof body.attribution?.[key] === "string" ? body.attribution[key].slice(0, 200) : undefined]).filter(([, value]) => value));
  const metadata = Object.fromEntries(["ref", "referral_code", "campaign_id"].map((key) => [key, typeof body.attribution?.[key] === "string" ? body.attribution[key].slice(0, 200) : undefined]).filter(([, value]) => value));
  const eventMetadata = Object.fromEntries(["releaseId", "trackIndex"].map((key) => [key, typeof body.metadata?.[key] === "number" ? body.metadata[key] : undefined]).filter(([, value]) => value !== undefined));
  const eligibility = session ? await getFirstReleaseEligibility(session.sub).catch(() => null) : null;
  const userAgent = request.headers.get("user-agent") || "";
  const deviceType = /mobile|android|iphone|ipod/i.test(userAgent) ? "mobile" : /ipad|tablet/i.test(userAgent) ? "tablet" : "desktop";
  await trackFirstReleaseEvent({ event: `client_${event}`, userId: session?.sub, attribution, metadata: { source: "client", landing_page: "/first-release", authenticated: Boolean(session), eligibility_state: eligibility?.reason ?? "anonymous", device_type: deviceType, ...metadata, ...eventMetadata } }).catch(() => undefined);
  return NextResponse.json({ success: true });
}
