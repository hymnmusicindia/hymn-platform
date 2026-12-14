import { instagramProfilePattern } from "@/lib/validation";
import type { ArtistProfile } from "@/lib/types";

export const artistCreditNames = (value: string) => value.split(",").map(name => name.trim()).filter(Boolean);
export const restoreArtistProfileIds = (value: unknown) => Array.isArray(value) ? value.map(Number).filter(id => Number.isInteger(id) && id > 0) : [];
export function mapDraftArtistProfile(card: { id: number; userId: number; artistName: string; spotifyArtistId?: string | null; spotifyProfileUrl?: string | null; appleArtistId?: string | null; appleMusicProfileUrl?: string | null; instagramUrl?: string | null; youtubeUrl?: string | null; imageUrl?: string | null; followers?: number | null; isPrimary?: boolean; archivedAt?: Date | null; role?: string | null; createdAt: Date; updatedAt: Date }): ArtistProfile {
  let role: { type?: string; artistName?: string; legalName?: string } | null = null;
  try { role = card.role ? JSON.parse(card.role) : null; } catch { role = null; }
  return { id: card.id, userId: card.userId, name: card.artistName, spotifyArtistId: card.spotifyArtistId ?? null, spotifyUrl: card.spotifyProfileUrl ?? null, appleArtistId: card.appleArtistId ?? null, appleUrl: card.appleMusicProfileUrl ?? null, instagramUrl: card.instagramUrl ?? null, youtubeUrl: card.youtubeUrl ?? null, imageUrl: card.imageUrl ?? null, followers: card.followers ?? null, isLinked: Boolean(card.spotifyProfileUrl || card.appleMusicProfileUrl), isPrimary: Boolean(card.isPrimary), isProducer: role?.type === "producer", producerArtistName: role?.type === "producer" ? role.artistName || card.artistName : undefined, producerLegalName: role?.type === "producer" ? role.legalName || null : undefined, archivedAt: card.archivedAt?.toISOString() ?? null, createdAt: card.createdAt.toISOString(), updatedAt: card.updatedAt.toISOString() };
}
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
// An explicit replacement can retire an archived card for the same artist.
// Keep unknown IDs visible so unrelated credits are never silently discarded.
export function selectPrimaryArtistProfile(ids: number[], profiles: Record<number, ArtistProfile>, selected: ArtistProfile) {
  return [...new Set([...ids.filter(id => {
    const previous = profiles[id];
    return !previous?.archivedAt || !sameName(previous.name, selected.name);
  }), selected.id])];
}
export function hasArtistInstagram(profile: Pick<ArtistProfile, "instagramUrl">) { return instagramProfilePattern.test(profile.instagramUrl?.trim() || ""); }
export function artistSelectionIssue(names: string, ids: number[], profiles: ArtistProfile[], role: string, required = false): string | null {
  const selected = ids.map(id => profiles.find(profile => profile.id === id && !profile.archivedAt));
  if (selected.some(profile => !profile)) return `Select an available saved ${role} artist profile.`;
  if (required && !ids.length) return `Select at least one saved ${role} artist profile.`;
  if (role === "featured" && selected.some(profile=>profile && !artistCreditNames(names).some(name=>sameName(profile.name,name)))) return `Choose the matching featured artist profile for ${names}, or remove the unmatched selection.`;
  if (role !== "featured" && role !== "primary") for (const name of artistCreditNames(names)) if (!selected.some(profile => profile && sameName(profile.name, name))) return `Select or create a saved ${role} artist profile for ${name}.`;
  const incomplete = selected.find(profile => profile && profile.instagramUrl?.trim() && !hasArtistInstagram(profile));
  return incomplete ? `Add a valid Instagram profile to ${incomplete.name}'s saved artist profile before continuing.` : null;
}
// Keep unresolved legacy credits visible until the user links or removes them.
export function selectedArtistCreditNames(previousNames: string, previousProfiles: ArtistProfile[], selected: ArtistProfile[]) {
  const unresolved = artistCreditNames(previousNames).filter(name => ![...previousProfiles, ...selected].some(profile => sameName(profile.name, name)));
  return [...selected.map(profile => profile.name), ...unresolved].join(", ");
}
