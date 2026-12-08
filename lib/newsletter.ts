import crypto from "node:crypto";
import { getPublicAppUrl } from "@/lib/public-app-url";

export function normalizeNewsletterEmail(value: string) {
  return value.trim().toLowerCase();
}

export function newsletterToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] || character);
}

export function newsletterEmail(input: { subject?: string; message: string; unsubscribeToken: string; recipientName?: string; imageUrl?: string | null; imageAlt?: string | null; ctaLabel?: string | null; ctaUrl?: string | null; plainText?: boolean }) {
  const contactUrl = "https://wa.me/918793643228";
  const unsubscribeUrl = `${getPublicAppUrl()}/newsletter/unsubscribe?token=${encodeURIComponent(input.unsubscribeToken)}`;
  const logoUrl = `${getPublicAppUrl()}/assets/hymnlogowhite.png`;
  const personalizedMessage = input.recipientName ? input.message.replaceAll("{username}", input.recipientName.trim() || "there") : input.message;
  if (input.plainText) {
    const button = input.ctaLabel && input.ctaUrl ? `<p style="margin:24px 0"><a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;padding:12px 18px;border-radius:6px;background:#25d366;color:#102218;text-decoration:none;font:600 15px Arial,sans-serif">${escapeHtml(input.ctaLabel)}</a></p>` : "";
    const htmlBody = personalizedMessage.split(/\r?\n/).map(line => line ? `<p style="margin:0 0 16px;font:15px/1.6 Arial,sans-serif;color:#222">${escapeHtml(line)}</p>` : `<div style="height:8px"></div>`).join("");
    const unsubscribe = `\n\nYou received this because you have a HYMN Music account. Unsubscribe: ${unsubscribeUrl}`;
    return { html: `<!doctype html><html><body style="margin:0;padding:24px;background:#fff"><main style="max-width:600px;margin:0 auto">${htmlBody}${button}<p style="margin-top:28px;font:12px/1.5 Arial,sans-serif;color:#777">You received this because you have a HYMN Music account. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a>.</p></main></body></html>`, text: `${input.subject ? `${input.subject}\n\n` : ""}${personalizedMessage}${input.ctaLabel && input.ctaUrl ? `\n\n${input.ctaLabel}: ${input.ctaUrl}` : ""}${unsubscribe}` };
  }
  const lines = personalizedMessage.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const body = lines.map(line => {
    const bullet = line.match(/^[•*-]\s*(.+)$/);
    if (bullet) return `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%"><tr><td width="28" valign="top"><span style="display:inline-block;width:18px;height:18px;border-radius:99px;background:#7757ff;color:#fff;text-align:center;font:700 12px/18px Arial,sans-serif">✓</span></td><td style="color:#dedde4;font:15px/22px Arial,sans-serif">${escapeHtml(bullet[1])}</td></tr></table></td></tr>`;
    return `<tr><td style="padding:0 0 16px;color:#c9c8d0;font:15px/24px Arial,sans-serif">${escapeHtml(line)}</td></tr>`;
  }).join("") + (input.ctaLabel && input.ctaUrl ? "" : `<tr><td style="padding:16px 0"><a href="${contactUrl}" style="display:inline-block;padding:14px 20px;border-radius:10px;background:#25d366;color:#102218;text-decoration:none;font:700 14px Arial,sans-serif">Contact HYMN on WhatsApp &rarr;</a></td></tr>`);
  const campaignImage = input.imageUrl ? `<img src="${escapeHtml(input.imageUrl)}" alt="${escapeHtml(input.imageAlt || "HYMN Music newsletter feature")}" width="552" style="display:block;width:100%;max-width:552px;height:auto;margin:24px 0 0;border:0;border-radius:14px;object-fit:cover">` : "";
  const cta = input.ctaLabel && input.ctaUrl ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:10px 0 4px"><tr><td bgcolor="#f4f1ff" style="border-radius:10px"><a href="${escapeHtml(input.ctaUrl)}" style="display:inline-block;padding:15px 22px;color:#15131c;text-decoration:none;font:700 15px Arial,sans-serif">${escapeHtml(input.ctaLabel)} &nbsp;→</a></td></tr></table>` : "";
  const subject = escapeHtml(input.subject || "An update from HYMN Music");
  return {
    html: `<!doctype html><html><body style="margin:0;background:#0b0b0e"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#0b0b0e"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;border:1px solid #292832;border-radius:18px;overflow:hidden;background:#18181d"><tr><td style="padding:24px 28px;border-bottom:1px solid #2b2a34;background:linear-gradient(135deg,#211d32,#17171c)"><img src="${logoUrl}" alt="HYMN Music" width="132" style="display:block;width:132px;height:auto;border:0"><p style="margin:16px 0 0;color:#9e8cff;font:700 11px/16px Arial,sans-serif;letter-spacing:2px;text-transform:uppercase">HYMN launch offer</p></td></tr><tr><td style="padding:34px 28px 12px"><h1 style="margin:0;color:#f7f6fa;font:700 34px/40px Arial,sans-serif;letter-spacing:-1px">${subject}</h1>${campaignImage}</td></tr><tr><td style="padding:18px 28px 30px"><table role="presentation" width="100%">${body}</table>${cta}</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #2b2a34;color:#85838e;font:12px/19px Arial,sans-serif">You received this because you joined HYMN Music updates.<br><a href="${unsubscribeUrl}" style="color:#c8c3dd">Unsubscribe</a> at any time.</td></tr></table></td></tr></table></body></html>`,
    text: `${input.subject ? `${input.subject}\n\n` : ""}${personalizedMessage}${input.ctaLabel && input.ctaUrl ? `\n\n${input.ctaLabel}: ${input.ctaUrl}` : `\n\nContact HYMN on WhatsApp: ${contactUrl}`}\n\nYou received this because you joined HYMN Music updates. Unsubscribe: ${unsubscribeUrl}`
  };
}
