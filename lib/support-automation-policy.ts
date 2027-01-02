import { supportArticles } from './support-chat-knowledge';

export const automationArticles = supportArticles.filter(article => ['identifiers', 'pricing', 'first-release', 'uploads', 'downloads', 'studio', 'account'].includes(article.id));
export function supportRequiresHuman(input: { message: string; category: string; attached?: boolean; callback?: boolean; followUp?: boolean }) {
  if (input.attached || input.callback || input.followUp) return true;
  if (['royalties', 'payments', 'subscriptions', 'agreements', 'release_correction', 'payout', 'account_access'].includes(input.category)) return true;
  return /refund|charged|deducted|payment|payout|withdraw|royalt|copyright|infring|legal|disput|reject|correction|takedown|fraud|hack|stolen|security|otp|password|bank|privacy|delete|confidential|secret|urgent|human|person|representative|still|again|already|not working|didn.t work|missing|failed|stuck|delay|where is|my release|my track|my order|my account/i.test(input.message);
}
export function redactSupportQuestion(message: string) {
  return message.slice(0, 2000)
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\b(?:gsk_|sk_|pay_|order_)[A-Za-z0-9_-]+/g, '[reference]')
    .replace(/\+?\d[\d\s().-]{5,}\d/g, '[number]');
}
/** Exact intents only. Keyword similarity alone must never trigger an outbound answer. */
export function approvedSupportIntent(message: string) {
  const text = message.trim().toLowerCase().replace(/[?!.]+$/g, '');
  if (/^(what is|what.s|explain) (a |an |the )?(upc|isrc)( code)?$/.test(text)) return 'identifiers';
  if (/^(what|how much) (are|is|does) (your |the |hymn )?(distribution )?(plans?|pricing|prices?|cost)( cost)?$/.test(text)) return 'pricing';
  if (/^(how (do|can) i|where (do|can) i) (find|download|access) (my )?(purchased |bought )?beat( files|s)?$/.test(text)) return 'downloads';
  return null;
}
export function approvedSupportReply(articleId: string) {
  const article = automationArticles.find(item => item.id === articleId);
  return article ? `HYMN support assistant\n\n${article.answer}\n\nLearn more: ${article.href}\n\nIf this does not answer your question, reply here and our team will take a closer look. Your ticket stays open.` : null;
}
