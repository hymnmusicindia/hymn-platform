"use client";
import { AdjacentServices } from './adjacent-services';
import {subscriptionPaymentFailureMessage} from "@/lib/subscription-recurrence";
import {BeatBuyerFields,emptyBeatBuyer} from "./beat-buyer-fields";
import {beatBuyerDetailsSchema} from "@/lib/beat-buyer-details";
import { loadBioRazorpay as loadRazorpayScript } from "@/lib/client-razorpay";

import { customerMessage } from "@/lib/customer-message";
import { cancelUnpaidCheckout } from "@/lib/client-checkout-reservation";
import { trackConversion } from '@/lib/conversion-client';

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, BadgePercent, CheckCircle2, Gift, Loader2, ShieldCheck, X } from "lucide-react";

type CheckoutItem =
  | { type: "beat"; beatId: number; licenseType: "mp3" | "wav" | "stems" | "exclusive" | "general" | "basic" | "premium" }
  | { type: "distribution"; plan: "one_time" | "half_yearly" | "yearly" | "yearly_plus"; trackCount: number; platforms: string[]; youtubeContentIdEnabled?: boolean; extraArtistSlots?: number };

type CheckoutQuote = {
  productId: string;
  lineItems: Array<{ usageTerms?:Array<{label:string;value:string}>; licenceClauses?:Array<{title:string;body:string}>; productId: string; label: string; description: string; quantity: number; unitPrice: number; total: number }>;
  originalPrice: number;
  couponCode: string | null;
  couponDiscount: number;
  referralCreditsApplied: number;
  referralCreditBalance: number;
  referralBenefitApplied: number;
  finalAmount: number;
  messages: string[];
};

type RazorpayResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = {
  open: () => void;
  close: () => void;
  on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
};

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

function formatMoney(value: number) {
  return `Rs ${Number(value || 0).toLocaleString("en-IN")}`;
}

function defaultItems(product?: string | null, extraArtistSlots = 0): CheckoutItem[] {
  if (product === "subscription-half_yearly") {
    return [{ type: "distribution", plan: "half_yearly", trackCount: 1, platforms: ["Spotify", "Apple Music"] }];
  }
  if (product === "subscription-yearly") {
    return [{ type: "distribution", plan: "yearly", trackCount: 1, platforms: ["Spotify", "Apple Music"] }];
  }
  if (product === "subscription-yearly_plus") {
    return [{ type: "distribution", plan: "yearly_plus", extraArtistSlots, trackCount: 1, platforms: ["Spotify", "Apple Music"] }];
  }
  return [{ type: "distribution", plan: "one_time", trackCount: 1, platforms: ["Spotify", "Apple Music"] }];
}

function readBeatCart(): CheckoutItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("hymn-beat-cart");
    const items = raw ? JSON.parse(raw) as Array<{ beatId?: number; licenseType?: string }> : [];
    return items
      .filter((item): item is { beatId: number; licenseType: "mp3" | "wav" | "stems" | "exclusive" | "general" | "basic" | "premium" } => Boolean(item.beatId) && (["mp3", "wav", "stems", "exclusive", "general", "basic", "premium"] as string[]).includes(String(item.licenseType)))
      .map((item) => ({ type: "beat", beatId: item.beatId, licenseType: item.licenseType }));
  } catch {
    return [];
  }
}



export function CheckoutExperience({ product, extraArtistSlots = 0, initialItems, onCompleted, onBusyChange }: { product?: string | null; extraArtistSlots?: number; initialItems?: CheckoutItem[]; onCompleted?: () => void; onBusyChange?: (busy:boolean) => void }) {
  const [buyerDetails,setBuyerDetails]=useState(emptyBeatBuyer);
  const [items, setItems] = useState<CheckoutItem[]>(() => initialItems ?? (product === "beatstore" ? [] : defaultItems(product, extraArtistSlots)));
  const [couponInput, setCouponInput] = useState("");
  const [couponCode, setCouponCode] = useState<string | undefined>();
  const [useReferralCredits, setUseReferralCredits] = useState(false);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [orderReference,setOrderReference]=useState<string|null>(null);
  const conversionService = product?.startsWith('subscription-')?'subscriptions':items.some(item=>item.type==='beat')||product==='beatstore'?'beats':'distribution';
  useEffect(()=>{trackConversion(conversionService,'service_viewed');trackConversion(conversionService,'action_clicked');trackConversion(conversionService,'checkout_started');},[conversionService]);
  useEffect(()=>{onBusyChange?.(paying);},[paying,onBusyChange]);

  useEffect(() => {
    if (product === "beatstore" && !initialItems) {
      const cartItems = readBeatCart();
      setItems(cartItems);
    }
  }, [product, initialItems]);

  const payload = useMemo(() => ({ items, couponCode, useReferralCredits }), [couponCode, items, useReferralCredits]);

  useEffect(() => {
    let active = true;
    async function refreshQuote() {
      setLoading(true);
      setFeedback(null);
      setQuote(null);
      if (!payload.items.length) {
        setFeedback("Your cart is empty. Add a beat from the Beat Store to continue.");
        setLoading(false);
        return;
      }
      try {
        const response = await fetch("/api/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not calculate checkout.");
        if (active) setQuote(data.quote);
      } catch (error) {
        if (active) setFeedback(error instanceof Error ? error.message : "Could not calculate checkout.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void refreshQuote();
    return () => {
      active = false;
    };
  }, [payload]);

  useEffect(()=>{setBuyerDetails(value=>({...value,acceptedTerms:false}));},[items]);
  function applyCoupon() {
    setCouponCode(couponInput.trim() || undefined);
  }

  function removeCoupon() {
    setCouponInput("");
    setCouponCode(undefined);
  }

  async function proceedToPay() {
    if (!quote || loading || paying || !items.length) return;
    const buyer=items.some(item=>item.type==="beat")?beatBuyerDetailsSchema.safeParse(buyerDetails):null;
    if(buyer&&!buyer.success){setFeedback(buyer.error.issues[0].message);trackConversion(conversionService,'payment_failed','validation');return;}
    trackConversion(conversionService,'payment_attempted');
    setPaying(true);
    setFeedback(null);
    let createdOrderId: string | null = null;
    try {
      const response = await fetch("/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({...payload,...(buyer?.success?{buyerDetails:buyer.data}:{})})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create order.");
      setOrderReference(data.orderId||data.subscriptionId||null);

      if (!data.requiresPayment) {
        setSuccess(true); onCompleted?.();
        setQuote(data.quote);
        setPaying(false);
        if (product === "beatstore" && !initialItems) {
          window.localStorage.removeItem("hymn-beat-cart");
          window.dispatchEvent(new CustomEvent("hymn-cart-updated", { detail: { items: [] } }));
        }
        if (data.reviewEligibility) window.dispatchEvent(new CustomEvent("hymn:purchase-review-eligible", { detail: data.reviewEligibility }));
        return;
      }

      if (product === "beatstore") createdOrderId = data.orderId;
      await loadRazorpayScript();
      if (!window.Razorpay) throw new Error("Razorpay is unavailable.");

      let paymentReturned = false;
      const checkout = new window.Razorpay({
        key: data.key,
        amount: data.amount,
        currency: data.currency,
        name: "HYMN",
        description: "Secure HYMN checkout",
        ...(buyer?.success?{prefill:{name:buyer.data.legalName,contact:buyer.data.phone}}:{}),
        ...(data.billingType === "subscription" ? { subscription_id: data.subscriptionId } : { order_id: data.orderId }),
        handler: async (payment: RazorpayResponse) => {
          paymentReturned = true;
          try {
            const verifyResponse = await fetch(data.billingType === "subscription" ? "/api/subscriptions/create" : "/api/checkout/verify-payment", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payment)
            });
            const verifyData = await verifyResponse.json();
            if (!verifyResponse.ok) throw new Error(verifyData.error || "Payment verification failed.");
            setSuccess(true); onCompleted?.();
            if (verifyData.reviewEligibility) window.dispatchEvent(new CustomEvent("hymn:purchase-review-eligible", { detail: verifyData.reviewEligibility }));
            if (product === "beatstore" && !initialItems) {
              window.localStorage.removeItem("hymn-beat-cart");
              window.dispatchEvent(new CustomEvent("hymn-cart-updated", { detail: { items: [] } }));
            }
          } catch (error) {
            trackConversion(conversionService,'payment_failed','verification');
            setFeedback(error instanceof Error ? error.message : "Payment verification failed.");
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            if(!paymentReturned)trackConversion(conversionService,'payment_cancelled');
            if (!paymentReturned && createdOrderId) void cancelUnpaidCheckout(createdOrderId).finally(() => setPaying(false));
            else if (!paymentReturned) setPaying(false);
          }
        }
      });
      checkout.on("payment.failed", (response) => {
        trackConversion(conversionService,'payment_failed','provider');
        setFeedback(subscriptionPaymentFailureMessage(response.error?.description));
      });
      checkout.open();
    } catch (error) {
      trackConversion(conversionService,'payment_failed','network');
      if (createdOrderId) await cancelUnpaidCheckout(createdOrderId);
      setFeedback(error instanceof Error ? error.message : "Checkout failed.");
      setPaying(false);
    }
  }

  return (
    <section className="shell py-10">
      <div className="grid gap-6 lg:grid-cols-[1.1fr,0.9fr]">
        <div className="surface-card p-6 sm:p-8">
          <h1 className="text-4xl font-semibold" style={{ color: "var(--text)" }}>Review before payment.</h1>
          <p className="mt-3 text-sm leading-6" style={{ color: "var(--text-muted)" }}>
            Review your items, discounts and credits. Your final total is confirmed before you pay.
          </p>

          <div className="mt-6 grid gap-3">
            {quote?.lineItems.map((item) => (
              <article key={item.productId} className="rounded-[1.2rem] border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold" style={{ color: "var(--text)" }}>{item.label}</h2>
                    <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{item.description}</p>
                  </div>
                  <p className="text-sm font-semibold" style={{ color: "var(--text)" }}>{formatMoney(item.total)}</p>
                </div>
                {item.licenceClauses?.some(clause=>clause.title==="Additional producer royalty"||clause.title==="Additional contractual fee")&&<p role="note" className="mt-3 rounded-lg border border-[var(--border)] p-3 text-xs leading-5"><strong>Additional producer payments apply.</strong> This purchase includes royalty or fee obligations beyond the checkout price. Review the full licence terms below; these payments are arranged directly with the producer.</p>}{item.usageTerms?<details className="mt-4 border-t border-[var(--border)] pt-3 text-sm"><summary className="cursor-pointer font-semibold">Licence terms for this purchase</summary><dl className="mt-3 grid grid-cols-2 gap-3">{item.usageTerms.map(row=><div key={row.label}><dt className="text-xs text-[var(--text-muted)]">{row.label}</dt><dd className="font-semibold">{row.value}</dd></div>)}</dl><ol className="mt-4 space-y-3">{item.licenceClauses?.map(clause=><li key={clause.title}><strong>{clause.title}</strong><p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">{clause.body}</p></li>)}</ol></details>:null}
              </article>
            ))}
            {loading ? <p className="text-sm" style={{ color: "var(--text-muted)" }}>Refreshing checkout...</p> : null}
          </div>

          {items.some(item=>item.type==="beat")&&!success&&<BeatBuyerFields value={buyerDetails} onChange={setBuyerDetails} disabled={paying}/>}
          {product === "beatstore" ? <><div className="mt-6 rounded-[1.4rem] border p-4" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
            <div className="flex items-center gap-2">
              <BadgePercent className="h-4 w-4" style={{ color: "var(--text-soft)" }} />
              <p className="text-sm font-semibold" style={{ color: "var(--text)" }}>Coupon code</p>
            </div>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input className="field flex-1" value={couponInput} onChange={(event) => setCouponInput(event.target.value.toUpperCase())} placeholder="WELCOME100" />
              {couponCode ? (
                <button type="button" className="btn-outline pressable" onClick={removeCoupon}>
                  <X className="h-4 w-4" />
                  Remove
                </button>
              ) : (
                <button type="button" className="btn-primary pressable" onClick={applyCoupon}>Apply</button>
              )}
            </div>
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-[1.4rem] border p-4" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
            <input type="checkbox" className="mt-1" checked={useReferralCredits} onChange={(event) => setUseReferralCredits(event.target.checked)} />
            <span>
              <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text)" }}>
                <Gift className="h-4 w-4" />
                Apply HYMN checkout credits
              </span>
              <span className="mt-1 block text-sm" style={{ color: "var(--text-muted)" }}>
                Available balance: {formatMoney(quote?.referralCreditBalance ?? 0)}
              </span>
            </span>
          </label></> : <p className="mt-6 text-sm" style={{ color: "var(--text-muted)" }}>Your subscription uses recurring billing. Access becomes available once payment is confirmed.</p>}
        </div>

        <aside className="surface-card self-start p-6 sm:p-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" style={{ color: "var(--text-soft)" }} />
            <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>Your payment summary</h2>
          </div>

          <div className="mt-6 space-y-3 text-sm">
            {[
              ["Original price", quote?.originalPrice ?? 0],
              ["Coupon discount", -(quote?.couponDiscount ?? 0)],
              ["Checkout credits used", -(quote?.referralCreditsApplied ?? 0)]
            ].map(([label, value]) => (
              <div key={label as string} className="flex items-center justify-between gap-4">
                <span style={{ color: "var(--text-muted)" }}>{label}</span>
                <span className="font-semibold" style={{ color: "var(--text)" }}>{formatMoney(Number(value))}</span>
              </div>
            ))}
          </div>

          <div className="mt-5 border-t pt-5" style={{ borderColor: "var(--border)" }}>
            <p className="text-sm" style={{ color: "var(--text-soft)" }}>Final payable amount</p>
            <p className="mt-2 text-4xl font-semibold" style={{ color: "var(--text)" }}>{formatMoney(quote?.finalAmount ?? 0)}</p>
          </div>

          {quote?.messages.length ? (
            <div className="mt-5 grid gap-2">
              {quote.messages.map((message) => (
                <p key={message} className="flex items-center gap-2 text-sm" style={{ color: "var(--text-muted)" }}>
                  <CheckCircle2 className="h-4 w-4" style={{ color: "var(--money)" }} />
                  {customerMessage(message)}
                </p>
              ))}
            </div>
          ) : null}

          {feedback ? <p className="mt-4 text-sm" style={{ color: "var(--danger)" }}>{customerMessage(feedback)}</p> : null}
          {success ? (
            <div className="mt-5 rounded-[1.2rem] border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-soft)" }}>
              <p className="font-semibold" style={{ color: "var(--text)" }}>{product === "beatstore" ? "Purchase confirmed." : "Subscription authorization received."}</p>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>{product === "beatstore" ? "Your purchases are available in your dashboard." : "Check your dashboard for the latest payment and subscription status."}</p>
              {orderReference?<p className="mt-3 break-all text-xs text-[var(--text-muted)]">Reference: {orderReference}</p>:null}
              <Link href={product==='beatstore'?'/dashboard?tab=purchases':'/dashboard?tab=subscription'} className="btn-outline pressable mt-4 inline-flex">{product==='beatstore'?'Open purchases & licence files':'View subscription status'}</Link>
              {product === "beatstore" ? <AdjacentServices purchased="beat"/> : null}
            </div>
          ) : (
            <button type="button" className="btn-primary pressable mt-6 w-full" disabled={loading || paying || !quote} onClick={proceedToPay}>
              {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {paying?'Confirming your payment…':quote?`Pay ${formatMoney(quote.finalAmount)} securely`:'Loading your total…'}
            </button>
          )}
          {!success&&<p className="mt-4 text-xs leading-6 text-[var(--text-muted)]">{product==='beatstore'?'Your selected licence and included downloads are listed above. Access follows payment confirmation.':'Review the recurring billing amount and schedule in the payment window before authorising.'} <Link href="/policies/refund-policy" className="underline">Cancellation & refund terms</Link> · <Link href="/contact" className="underline">Payment help</Link></p>}
        </aside>
      </div>
    </section>
  );
}

// vercel trigger 2
