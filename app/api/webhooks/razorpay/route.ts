import { promotionWebhook } from '@/lib/marketplace-promotions';
import { processAgreementWebhook } from "@/lib/agreement-studio-server";
import { NextResponse } from "next/server";
import { receiveRazorpayEvent, processRazorpayEvent } from "@/lib/payment-webhooks";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { processPlaylistReviewWebhook } from "@/lib/playlist-review-webhook";
import { processArPaymentWebhook } from '@/lib/ar-consultation-payment';

export async function POST(request: Request) {
  const rawBody = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!verifyRazorpayWebhookSignature(rawBody, signature)) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  let payload: unknown;
  try { payload = JSON.parse(rawBody.toString("utf8")); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  try { if(await promotionWebhook(payload)) return NextResponse.json({received:true,product:'marketplace_promotion'}); }
  catch { return NextResponse.json({received:true,retryRequired:true},{status:500}); }
  try { if (await processAgreementWebhook(payload)) return NextResponse.json({ received: true, product: "agreement_studio" }); }
  catch { return NextResponse.json({ received: true, retryRequired: true }, { status: 500 }); }
  try { if (await processPlaylistReviewWebhook(payload)) return NextResponse.json({ received: true, product: "playlist_review" }); }
  catch { return NextResponse.json({ received: true, retryRequired: true }, { status: 500 }); }
  try { if(await processArPaymentWebhook(payload)) return NextResponse.json({received:true,product:'ar_consultation'}); }
  catch { return NextResponse.json({received:true,retryRequired:true},{status:500}); }
  const event = await receiveRazorpayEvent(rawBody, payload as never);
  if (event.processingState === "processed") return NextResponse.json({ received: true, duplicate: true });
  try { await processRazorpayEvent(event.id); return NextResponse.json({ received: true }); }
  catch { return NextResponse.json({ received: true, retryRequired: true }, { status: 500 }); }
}
// vercel trigger 9
