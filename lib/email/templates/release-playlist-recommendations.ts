import {playlistCoverUrl} from '@/lib/home-playlists';
import 'server-only';
import { emailLayout, emailText } from '../email-templates';
import { getPublicAppUrl } from '@/lib/public-app-url';
import { accountUnsubscribeToken } from '@/lib/registered-user-campaign';
import { customerBrandText } from '@/lib/customer-message';

export type PlaylistEmailPick = { id: number; name: string; image: string; reason: string; feeMinor: number };
export function releasePlaylistRecommendationEmail(input: { userId: number; userName: string; releaseId: number; title: string; artistName: string; genre: string; picks: PlaylistEmailPick[] }) {
  if (!input.picks.length || input.picks.some(pick => !Number.isSafeInteger(pick.feeMinor) || pick.feeMinor <= 0 || !/^[1-4]$/.test(pick.image))) throw new Error('Valid, priced playlist recommendations are required.');
  const origin = getPublicAppUrl();
  const money = (minor: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(minor / 100);
  const price = money(Math.min(...input.picks.map(pick => pick.feeMinor)));
  const href = `${origin}/dashboard/playlists?releaseId=${input.releaseId}`;
  const preserveNames = [input.title, input.artistName, ...input.picks.map(pick => pick.name)];
  const subject = customerBrandText(`Playlist picks for ${input.title} · reviews from ${price}`, preserveNames);
  const model = {
    title: 'Your next listeners could start here.', greeting: `Hi ${input.userName || 'there'},`,
    body: `You have taken the first step with “${input.title}”. A well-matched playlist can introduce your music to new listeners and may support organic stream growth. Explore these picks based on your release’s genre and listening mood, with curator reviews from ${price} per track.`,
    ctaLabel: 'Find my playlist fit', ctaUrl: href,
    notice: 'The fee pays for curator listening and written feedback, not placement. Playlist placement, listener numbers and stream growth are not guaranteed. Your distribution continues independently of optional services.',
    cards: input.picks.map(pick => ({ title: pick.name, body: pick.reason, imageUrl: `${origin}${playlistCoverUrl(pick.image)}`, href: `${href}&playlistId=${pick.id}`, priceLabel: `${money(pick.feeMinor)} per track review` })),
    sections: [
      { title: 'One clear next step', body: 'Listen to the playlists, choose the closest fit and submit a track from your HYMN catalogue. You can reserve a review before release; the review starts when your track is live and its listening link is ready.' },
      /hip.?hop|rap/i.test(input.genre) ? { title: 'Planning your next single?', body: 'Explore licensed beats and compare the sound and licence terms before you buy. A good fit matters more than adding extras.', linkLabel: 'Explore beats for my next record', linkUrl: `${origin}/beat-store` } : { title: 'For the record you make next', body: 'Compare mixing and mastering engineers for your next recording, with the scope and price shown before booking.', linkLabel: 'Explore HYMN Studio', linkUrl: `${origin}/studio` }
    ],
    marketing: { unsubscribeUrl: `${origin}/newsletter/unsubscribe?token=${encodeURIComponent(accountUnsubscribeToken(input.userId))}` }, preserveNames
  };
  return { subject, html: emailLayout(model), text: emailText(model), preserveNames };
}
