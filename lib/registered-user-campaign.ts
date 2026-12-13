import { createHmac, timingSafeEqual } from 'node:crypto';
import { getUserSessionSecret } from '@/lib/env';
import { getPublicAppUrl } from '@/lib/public-app-url';

export type RegisteredUserCampaign = { kind: 'registered_user_campaign_v1'; userIds: number[]; theme: 'black_friday_first_release' | 'founder_thank_you'; format?: 'designed' | 'plain_text' };
export function readRegisteredUserCampaign(value: string): RegisteredUserCampaign | null {
  if (!value.trim().startsWith('{')) return null;
  let parsed: unknown; try { parsed = JSON.parse(value); } catch { return null; }
  const data = parsed as Partial<RegisteredUserCampaign> | null;
  if (data?.kind !== 'registered_user_campaign_v1') return null;
  if (!['black_friday_first_release', 'founder_thank_you'].includes(String(data.theme)) || !Array.isArray(data.userIds) || !data.userIds.length || data.userIds.length > 100000 || data.userIds.some(id => !Number.isSafeInteger(id) || id < 1) || new Set(data.userIds).size !== data.userIds.length) throw Error('Invalid registered-user campaign audience.');
  if (data.format !== undefined && !['designed', 'plain_text'].includes(data.format)) throw Error('Invalid registered-user campaign format.');
  return data as RegisteredUserCampaign;
}
export function accountUnsubscribeToken(userId: number, secret = getUserSessionSecret()) {
  const value = `account-marketing:${userId}`;
  return `${value}:${createHmac('sha256', secret).update(value).digest('hex')}`;
}
export function accountUnsubscribeUserId(token: string, secret = getUserSessionSecret()) {
  const match = token.match(/^account-marketing:([1-9]\d*):([a-f0-9]{64})$/);
  if (!match) return null;
  const id = Number(match[1]); if (!Number.isSafeInteger(id)) return null;
  const actual = Buffer.from(token); const expected = Buffer.from(accountUnsubscribeToken(id, secret));
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? id : null;
}
export function blackFridayCampaignEmail(input: { userId: number; subject: string; message: string; ctaUrl: string; secret?: string }) {
  const escape = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
  const unsubscribe = `${getPublicAppUrl()}/newsletter/unsubscribe?token=${encodeURIComponent(accountUnsubscribeToken(input.userId, input.secret))}`;
  const text = `${input.subject}\n\n${input.message}\n\nCheck my eligibility: ${input.ctaUrl}\n\nYou received this promotional email because you have a HYMN account. Unsubscribe: ${unsubscribe}`;
  const paragraphs = input.message.split(/\r?\n\r?\n/).map(p => `<p style="margin:0 0 18px">${escape(p).replace(/\r?\n/g,'<br>')}</p>`).join('');
  const bars = [8,18,27,13,34,22,42,29,18].map(height => `<td width="12" valign="middle" style="padding:0 3px"><div style="height:${height}px;background:#7b8b9e;border-radius:2px;font-size:0;line-height:0">&nbsp;</div></td>`).join('');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(input.subject)}</title></head>
<body style="margin:0;background:#e9edf1;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">Your first single's base distribution fee is on HYMN. Eligibility applies.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #d7dee6;border-radius:18px;overflow:hidden">
<tr><td bgcolor="#0e1116" style="padding:28px 28px 24px;color:#f2f5f8;background:radial-gradient(ellipse at 95% 95%,#344151,#0e1116 74%)">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="middle"><img src="${getPublicAppUrl()}/assets/hymn-music-logo-320.webp" width="112" height="38" alt="HYMN Music" style="display:block;width:112px;height:38px;border:0"></td><td align="right" valign="middle" style="font-size:9px;line-height:15px;letter-spacing:1.8px;color:#b4c0ce">YOUR MUSIC.<br>MOVING FORWARD.</td></tr></table>
<div style="height:1px;background:#354150;margin:24px 0 28px;font-size:0;line-height:0">&nbsp;</div>
<p style="margin:0 0 18px;font-size:10px;line-height:16px;letter-spacing:2.8px;color:#c4cfdb;font-weight:bold">BLACK FRIDAY SPECIAL</p>
<h1 style="margin:0;font-size:38px;line-height:1.08;letter-spacing:-1.5px;font-weight:bold;color:#f2f5f8">FIRST RELEASE<br><span style="font-size:78px;line-height:1.12;color:#ffffff">FREE.</span></h1>
<p style="margin:18px 0 25px;font-size:16px;line-height:24px;color:#c8d2df">Your sound deserves its first release.<br>Let HYMN cover the first step.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 28px"><tr><td bgcolor="#edf2f7" style="border-radius:8px"><a href="${escape(input.ctaUrl)}" style="display:inline-block;padding:15px 21px;color:#111820;font-size:14px;font-weight:bold;text-decoration:none">Claim my first release &rarr;</a></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #354150"><tr><td style="padding-top:20px;font-size:10px;line-height:17px;color:#b9c5d3">ONE ELIGIBLE SINGLE<br><strong style="font-size:12px;color:#f2f5f8">Base distribution fee covered.</strong></td><td align="right" style="padding-top:20px"><table role="presentation" cellpadding="0" cellspacing="0" style="width:108px;height:44px"><tr>${bars}</tr></table></td></tr></table>
<p style="margin:12px 0 0;color:#a9b6c6;font-size:10px;line-height:16px">Optional extras cost separately. Eligibility and standard review apply.</p>
</td></tr>
<tr><td style="padding:30px 28px 14px;color:#364252;font-size:14px;line-height:23px">${paragraphs}<p style="margin:24px 0 0;padding-top:20px;border-top:1px solid #e1e6ec;font-size:12px;line-height:20px;color:#637185">Questions about your first release?<br><a href="https://wa.me/918793643228" style="color:#1e344f;font-weight:bold;text-decoration:underline">Talk to the HYMN team</a> or reply to this email.</p></td></tr>
<tr><td style="padding:20px 28px 24px;color:#788493;font-size:10px;line-height:17px">You received this promotional email because you have a HYMN account.<br><a href="${escape(unsubscribe)}" style="color:#637185;text-decoration:underline">Unsubscribe from promotional emails</a></td></tr>
</table><p style="margin:18px 0 0;color:#788493;font-size:9px;letter-spacing:2px">HYMN MUSIC &middot; MADE FOR INDEPENDENT ARTISTS</p>
</td></tr></table></body></html>`;
  return { html, text };
}

export function founderThankYouEmail(input: { userId: number; recipientName: string; subject: string; message: string; ctaLabel: string; ctaUrl: string; format?: 'designed' | 'plain_text'; secret?: string }) {
  const escape = (value: string) => value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
  const unsubscribe = `${getPublicAppUrl()}/newsletter/unsubscribe?token=${encodeURIComponent(accountUnsubscribeToken(input.userId, input.secret))}`;
  const personalized = input.message.replaceAll('{username}', input.recipientName.trim() || 'there');
  const text = `${input.subject}\n\n${personalized}${input.ctaLabel && input.ctaUrl ? `\n\n${input.ctaLabel}: ${input.ctaUrl}` : ''}\n\nYou received this because you have a HYMN account. Unsubscribe from promotional emails: ${unsubscribe}`;
  if (input.format === 'plain_text') return { text };
  const body = personalized.split(/\r?\n/).map(line => line ? `<p style="margin:0 0 14px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#222">${escape(line)}</p>` : '<div style="height:8px"></div>').join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(input.subject)}</title></head><body style="margin:0;padding:24px;background:#fff;font-family:Arial,Helvetica,sans-serif"><main style="max-width:600px;margin:0 auto">${body}<p style="margin:24px 0"><a href="${escape(input.ctaUrl)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#25d366;color:#102218;text-decoration:none;font:600 15px Arial,sans-serif">${escape(input.ctaLabel)}</a></p><p style="margin-top:28px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#777">You received this because you have a HYMN account. <a href="${escape(unsubscribe)}">Unsubscribe from promotional emails</a>.</p></main></body></html>`;
  return { html, text };
}
