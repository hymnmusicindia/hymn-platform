/** Discovery only: selections and query parameters never create purchase entitlements. */
export const BUNDLE_SERVICES = [
  { id: 'mixing', title: 'Mixing & mastering', detail: 'Choose a sound engineer and finish your recordings.', interest: 'MIX_MASTER' },
  { id: 'distribution', title: 'Music distribution', detail: 'One single. Your next release on streaming platforms.', interest: 'DISTRIBUTION' },
  { id: 'curation', title: 'Playlist consideration', detail: 'A HYMN editorial review of one track for playlist consideration.', interest: 'PLAYLIST_CURATION' },
  { id: 'beat', title: 'Beat licence', detail: 'Find your sound, with the licence that fits your release.', interest: 'BEAT_PURCHASE' },
] as const;
export type BundleService = (typeof BUNDLE_SERVICES)[number]['id'];
export function normalizeBundleServices(values: readonly string[]): BundleService[] {
  return BUNDLE_SERVICES.filter(service => values.includes(service.id)).map(service => service.id);
}
export function recommendBundle(values: readonly string[]) {
  const services = normalizeBundleServices(values);
  const key = services.join('+');
  const titles: Record<string, string> = {
    'distribution+curation': 'Release & discovery', 'distribution+beat': 'Create & release',
    'curation+beat': 'Sound & discovery', 'distribution+curation+beat': 'The complete release',
    distribution: 'Your next release', curation: 'Your next audience', beat: 'Your next sound',
  };
  return { services, key, title: titles[key] ?? (services.includes('mixing') ? services.length > 1 ? 'Finish & release' : 'Finish your sound' : 'Build your next chapter'), isBundle: services.length > 1 };
}
export function bundleConsultationHref(values: readonly string[]) {
  const services = normalizeBundleServices(values);
  if (!services.length) return '/consultation';
  return `/consultation?${new URLSearchParams({ bundle: services.join(','), utm_source: 'website', utm_campaign: 'service-bundles' })}`;
}
/** Only recognized service IDs can become CRM context. Never trust a URL price. */
export function bundleConsultationContext(value: string | null) {
  const bundle = recommendBundle((value ?? '').split(','));
  if (!bundle.services.length) return null;
  return {
    interests: BUNDLE_SERVICES.filter(service => bundle.services.includes(service.id)).map(service => service.interest),
    note: `HYMN bundle enquiry: ${bundle.title}. Requested services: ${BUNDLE_SERVICES.filter(service => bundle.services.includes(service.id)).map(service => service.title).join(', ')}. Please confirm the licence, package price and any included benefits before purchase.`,
  };
}
