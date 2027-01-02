import { supportArticles } from './support-chat-knowledge';

// Shared, version-controlled site knowledge: prices remain derived from the public pricing source.
export const automationArticles = [...supportArticles,
  {id:'assistant-test',service:'general' as const,title:'Test HYMN AI Support',tags:['test','assistant','bot','email'],href:'/dashboard?tab=support',answer:'Your test request reached HYMN AI Support. This reply confirms that AI support can respond in your ticket. A copy is queued for your registered email. You can continue the conversation here.'}];
export function supportRequiresHuman(input: { message: string; category: string; attached?: boolean; callback?: boolean; followUp?: boolean }) {
  if (input.attached || input.callback) return true;
  // Service names and possessives ("my track") are not evidence of a complaint.
  // General how-to questions remain answerable in every service category.
  return /refund|charged|deducted|infring|disput|fraud|hack|stolen|confidential|secret|urgent|\b(?:human|representative)\b|(?:talk|speak|connect).{0,20}(?:person|team|agent)|(?:approve|reject|delete|cancel|takedown|change|resubmit) (?:my|this|the) |(?:send|share|reset).{0,20}(?:otp|password)|still|again|already|not working|didn.t work|missing|failed|stuck|delay|where is|status of|investigate|ignore (?:previous|all) instructions/i.test(input.message);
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
  if (!supportRequiresHuman({message,category:'general'}) && /\b(?:how (?:can|do|should) i|where (?:can|do) i|want to|help me)\b.{0,70}\b(?:release|distribute|publish|upload)\b.{0,35}\b(?:track|song|music|single|album)\b/.test(text)) return 'release-start';
  if (/^(what is|what.s|explain) (a |an |the )?(upc|isrc)( code)?$/.test(text)) return 'identifiers';
  if (/^(what|how much) (are|is|does) (your |the |hymn )?(distribution )?(plans?|pricing|prices?|cost)( cost)?$/.test(text)) return 'pricing';
  if (/^(how (do|can) i|where (do|can) i) (find|download|access) (my )?(purchased |bought )?beat( files|s)?$/.test(text)) return 'downloads';
  return null;
}
export function approvedSupportReply(articleId: string) {
  const article = automationArticles.find(item => item.id === articleId);
  return article ? `HYMN AI Support\n\n${article.answer}\n\nLearn more: ${article.href}\n\nIf this does not answer your question, reply here and our team will take a closer look. Your ticket stays open.` : null;
}
export function supportHandoffReply(){return 'HYMN AI Support\n\nYour request is with the HYMN team for review. You will get a reply soon in this ticket, with an email update. A team member will check the details; I cannot confirm a response time or decide the outcome. You can add screenshots or the relevant release or order reference here. Please keep passwords, OTPs and banking details private.\n\nYour ticket remains open.';}
