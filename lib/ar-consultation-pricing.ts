export const AR_HOURLY_RATE_INR = 600;
export const AR_PRICING_VERSION = 'ar-inr-600-400-v2';
export const AR_RATE_LABEL = '₹600 for the first hour, then ₹400 per additional hour';
export function arConsultationQuote(interests: readonly string[], hours = 1) {
  if(!interests.includes('ARTIST_DEVELOPMENT')) return null;
  if (!Number.isInteger(hours) || hours < 1 || hours > 8) throw new Error('Choose between one and eight consultation hours.');
  return {service:'ARTIST_DEVELOPMENT',currency:'INR',hourlyRateMinor:60000,additionalHourlyRateMinor:40000,hours,sessionMinutes:hours*60,amountMinor:(600+(hours-1)*400)*100,version:AR_PRICING_VERSION,paymentStatus:'NOT_COLLECTED' as 'NOT_COLLECTED'|'PAID'} as const;
}
export type ArConsultationQuote = NonNullable<ReturnType<typeof arConsultationQuote>>;
