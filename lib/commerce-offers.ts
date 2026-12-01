/** Integer-paise, HYMN-funded offers. Exclusive rights and third-party fees never share a bulk discount. */
export const BEAT_BULK_PRODUCT = 'beat-bulk-v1';
export const BEAT_SINGLE_PRICE = 120;
export const BULK_BEAT_COUPONS = { HYMN3: 3, HYMN5: 5, HYMN10: 10 } as const;
export function bulkRate(service: 'beat' | 'studio', quantity: number) {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) throw Error('Choose between 1 and 20 tracks.');
  return service === 'beat' ? quantity >= 10 ? 10 : quantity >= 5 ? 8 : quantity >= 3 ? 5 : 0
    : quantity >= 10 ? 5 : quantity >= 5 ? 4 : quantity >= 3 ? 3 : 0;
}
export function fundedBulkQuote(service: 'beat' | 'studio', originalMinor: number, quantity: number) {
  if (!Number.isSafeInteger(originalMinor) || originalMinor <= 0 || originalMinor > 100_000_000) throw Error('Invalid service price.');
  const rate = bulkRate(service, quantity);
  const discountMinor = Math.floor(originalMinor * rate / 100);
  const payableMinor = originalMinor - discountMinor;
  const sellerMinor = Math.ceil(originalMinor * (service === 'beat' ? 70 : 80) / 100);
  // Keep an 8% gross-price reserve for payment, refund and referral liabilities.
  const reserveMinor = Math.ceil(originalMinor * 8 / 100);
  if (payableMinor < sellerMinor + reserveMinor) throw Error('This offer cannot cover its payout and reserves.');
  return { originalMinor, discountMinor, payableMinor, sellerMinor, retainedMinor: payableMinor - sellerMinor, reserveMinor, rate, quantity };
}
export function studioBulkQuote(unitPrice: number, quantity: number) {
  if (!Number.isFinite(unitPrice) || unitPrice <= 0 || Math.round(unitPrice * 100) / 100 !== unitPrice) throw Error('Invalid Studio price.');
  return fundedBulkQuote('studio', Math.round(unitPrice * 100) * quantity, quantity);
}
export function fundedBeatCartQuote(pricesMinor: number[]) {
  if (!pricesMinor.every(price=>Number.isSafeInteger(price)&&price>0)) throw Error('Invalid beat price.');
  const offer=fundedBulkQuote('beat',pricesMinor.reduce((sum,price)=>sum+price,0),pricesMinor.length);
  const sellerMinor=pricesMinor.reduce((sum,price)=>sum+Math.ceil(price*70/100),0);
  if(offer.payableMinor<sellerMinor+offer.reserveMinor)throw Error('The selected prices cannot fund the bulk offer and reserves.');
  return {...offer,sellerMinor,retainedMinor:offer.payableMinor-sellerMinor};
}
/** New bulk offers must fund producer cash payouts, reserves and an 8% contribution floor from collected cash. */
export function bulkBeatCreditLimit(offer:ReturnType<typeof fundedBeatCartQuote>) {
  const operatingFloorMinor=Math.ceil(offer.originalMinor*8/100);
  return Math.floor(Math.max(0,offer.retainedMinor-offer.reserveMinor-operatingFloorMinor)/100);
}
export function allocateBulkBeatCashMinor(cashMinor:number,pricesMinor:number[]) {
  const offer=fundedBeatCartQuote(pricesMinor);
  if(!Number.isSafeInteger(cashMinor)||cashMinor<offer.sellerMinor||cashMinor>offer.payableMinor)throw Error('Bulk payment cannot fund the producer payouts.');
  const retained=cashMinor-offer.sellerMinor,total=BigInt(offer.originalMinor);
  const parts=pricesMinor.map(price=>Number(BigInt(retained)*BigInt(price)/total));
  let remainder=retained-parts.reduce((sum,value)=>sum+value,0);
  for(let i=0;remainder>0;i++,remainder--)parts[i%parts.length]++;
  return pricesMinor.map((price,index)=>({sellerMinor:Math.ceil(price*70/100),retainedMinor:parts[index],netMinor:Math.ceil(price*70/100)+parts[index]}));
}
export function isBeatSinglePackage(input: { selected: boolean; validPurchase: boolean; trackCount: number; releaseType: string; firstReleaseOffer: boolean }) {
  return input.selected && input.validPurchase && input.trackCount === 1 && input.releaseType === 'single' && !input.firstReleaseOffer;
}
export function applyCheckoutCredits(priceMinor:number,balanceRupees:number) {
  if(!Number.isSafeInteger(priceMinor)||priceMinor<0||!Number.isFinite(balanceRupees))throw Error('Invalid credit amount.');
  let credits=Math.min(Math.max(0,Math.floor(balanceRupees)),Math.floor(priceMinor/100));
  // The ledger stores whole rupees; leave at least INR 1 for a nonzero provider order.
  const remainder=priceMinor-credits*100;
  if(remainder>0&&remainder<100&&credits>0)credits--;
  return {credits,payableMinor:priceMinor-credits*100};
}
