export const conversionServices = ['beats','studio','distribution','playlists','consultation','agreements','subscriptions','promotion'] as const;
export type ConversionService = typeof conversionServices[number];
export const conversionStages = ['service_viewed','action_clicked','checkout_started','payment_attempted','payment_failed','payment_cancelled'] as const;
export type ConversionEvent = {id:string;session:string;service:ConversionService;stage:typeof conversionStages[number];device:'mobile'|'tablet'|'desktop';reason?:'network'|'validation'|'provider'|'verification'|'unknown'};
/** Classify only known services. Never retain URLs, searches, user text or entity IDs. */
export function conversionService(path:string, product?:string|null):ConversionService|null {
  if(path==='/checkout')return product?.startsWith('subscription-')?'subscriptions':product==='beatstore'?'beats':null;
  if(/^\/(?:beat-store|beats)(?:\/|$)/.test(path))return 'beats';
  if(/^\/(?:studio|mixing-mastering)(?:\/|$)/.test(path))return 'studio';
  if(/^\/(?:distribution|first-release)(?:\/|$)/.test(path))return 'distribution';
  if(/^\/(?:playlist-curation|playlist-reviews|dashboard\/playlists)(?:\/|$)/.test(path))return 'playlists';
  if(/^\/consultation(?:\/|$)/.test(path))return 'consultation';
  if(/^\/agreements(?:\/|$)/.test(path)&&!path.startsWith('/agreements/sign/'))return 'agreements';
  if(/^\/(?:subscriptions|pricing)(?:\/|$)/.test(path))return 'subscriptions';
  if(/^\/marketplace\/promote(?:\/|$)/.test(path))return 'promotion';
  return null;
}
export const conversionLabels:Record<ConversionService,string>={beats:'Beat Store',studio:'Mixing & mastering',distribution:'Distribution',playlists:'Playlist reviews',consultation:'Consultations',agreements:'Agreements',subscriptions:'Subscriptions',promotion:'Creator promotion'};
