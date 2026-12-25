export const AR_HOURLY_RATE_INR = 600;
export const AR_PRICING_VERSION = 'ar-inr-600-hour-v1';
export const AR_RATE_LABEL = '₹600/hour';
export function arConsultationQuote(interests: readonly string[]) {
  if(!interests.includes('ARTIST_DEVELOPMENT')) return null;
  return {service:'ARTIST_DEVELOPMENT',currency:'INR',hourlyRateMinor:AR_HOURLY_RATE_INR*100,sessionMinutes:60,amountMinor:AR_HOURLY_RATE_INR*100,version:AR_PRICING_VERSION,paymentStatus:'NOT_COLLECTED'} as const;
}
export type ArConsultationQuote = NonNullable<ReturnType<typeof arConsultationQuote>>;
