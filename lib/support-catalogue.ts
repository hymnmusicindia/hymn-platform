/** Shared customer/admin taxonomy. Legacy category values continue to resolve below. */
export const supportServices = [
  { id: 'distribution', title: 'Music distribution', hint: 'Releases, stores & corrections', reference: 'release', issues: [['delivery', 'Release date or store delivery'], ['correction', 'Changes requested or rejection'], ['metadata', 'Artwork, audio or credits'], ['takedown', 'Update or take down a release'], ['content_id', 'Content ID, claims or artist profiles']] },
  { id: 'subscriptions', title: 'Subscriptions & payments', hint: 'Plans, checkout & charges', reference: 'order', issues: [['plan_access', 'Plan access or limits'], ['payment', 'Payment failed or charged twice'], ['renewal', 'Renewal or cancellation'], ['refund', 'Refund or invoice question']] },
  { id: 'royalties', title: 'Royalties & payouts', hint: 'Statements, balances & withdrawals', reference: 'payout', issues: [['reports', 'Streams or royalty statements'], ['balance', 'Earnings or balance'], ['withdrawal', 'Withdrawal status'], ['kyc', 'Payout profile or verification']] },
  { id: 'beats', title: 'Beat Store', hint: 'Licences, downloads & selling', reference: 'purchase', issues: [['download', 'Purchased files or downloads'], ['licence', 'Licence or usage rights'], ['upload', 'Upload or publish a beat'], ['sale', 'Producer sales or earnings']] },
  { id: 'studio', title: 'HYMN Studio', hint: 'Projects, delivery & engineers', reference: 'studio', issues: [['project', 'Project or engineer communication'], ['delivery', 'Delivery or revision'], ['payment', 'Studio payment'], ['profile', 'Engineer profile or service']] },
  { id: 'agreements', title: 'Agreements & artist services', hint: 'Documents, reviews & consultations', reference: 'order', issues: [['agreement', 'Agreement, signing or document access'], ['playlist', 'Playlist review'], ['consultation', 'A&R consultation or appointment'], ['service', 'Another artist service']] },
  { id: 'account', title: 'Account & security', hint: 'Sign-in, profile & preferences', reference: '', issues: [['access', 'Sign-in or account access'], ['profile', 'Profile or contact details'], ['security', 'Account security'], ['privacy', 'Privacy or data request']] },
  { id: 'general', title: 'Something else', hint: 'We’ll help you find the right team', reference: '', issues: [['question', 'A question or another issue']] }
] as const;
export type SupportServiceKey = typeof supportServices[number]['id'];
export function supportService(key?: string) {
  const legacy: Record<string, string> = { release_correction: 'distribution', payment: 'subscriptions', payments: 'subscriptions', payout: 'royalties', beat_license: 'beats', account_access: 'account' };
  return supportServices.find(service => service.id === (legacy[key || ''] || key)) || supportServices[supportServices.length - 1];
}
export const supportIssueLabel = (service?: string, issue?: string) => supportService(service).issues.find(item => item[0] === issue)?.[1] || 'General support';
