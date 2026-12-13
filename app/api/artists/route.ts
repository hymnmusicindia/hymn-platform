import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { createArtistProfile, listArtistProfilesByUser } from "@/lib/db";
import { parseAppleArtistId } from "@/lib/spotify";
import { artistProfileCreateSchema, normalizeInstagramUrl } from "@/lib/validation";
import { getUserEntitlements } from "@/lib/entitlements";
import { ensureClaimedContributorParty } from "@/lib/contributor-identity";
import { prisma } from "@/lib/prisma";
import { refreshSpotifyArtistPhoto } from "@/lib/spotify-artist-photos";
import { findHubIdentity, publicHubCard } from '@/lib/artist-hub';

const LIMIT_MESSAGE = "You have reached your artist profile limit for your current plan. Upgrade to add more artist profiles.";

async function usage(userId: number) {
  const entitlements = await getUserEntitlements(userId);
  return { currentCount: entitlements.artistProfilesUsed, allowedLimit: entitlements.artistProfileLimit, canCreateMore: entitlements.canCreateArtistProfile };
}

function avatarDataUrl(name: string) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "A";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="100%" height="100%" fill="#18212f" rx="32"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial" font-size="48" fill="#ffffff">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export async function GET() {
  const result = await requireUser();
  if ("error" in result) return result.error;
  const [artists, artistUsage] = await Promise.all([listArtistProfilesByUser(result.user.id), usage(result.user.id)]);
  return NextResponse.json({ artists, ...artistUsage });
}

export async function POST(request: Request) {
  const result = await requireUser();
  if ("error" in result) return result.error;

  try {
    const payload = artistProfileCreateSchema.parse(await request.json());
    if (!payload.instagramUrl?.trim()) return NextResponse.json({ error: 'Instagram is required. Add the artist\'s Instagram profile link before continuing.', field: 'instagramUrl' }, { status: 400 });
    const name = payload.name.trim();
    const existing = (await listArtistProfilesByUser(result.user.id)).find(card => card.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) return NextResponse.json({ error: "This artist is already saved. Use the existing artist card or edit its details.", existingProfile: existing }, { status: 409 });
    const isLinked = Boolean(payload.hasLiveMusic);
    const spotifyUrl = isLinked ? payload.spotifyUrl?.trim() || "" : "";
    const appleUrl = isLinked ? payload.appleUrl?.trim() || "" : "";
    const hubMatch = await findHubIdentity({ spotifyUrl, appleUrl });
    if (hubMatch) return NextResponse.json({ error: 'This artist is already connected to HYMN. Add their existing artist card to continue.', hubMatch: publicHubCard(hubMatch) }, { status: 409 });
    const artistUsage = await usage(result.user.id);
    if (!artistUsage.canCreateMore) return NextResponse.json({ error: LIMIT_MESSAGE, ...artistUsage }, { status: 403 });

    if (isLinked && !spotifyUrl && !appleUrl) {
      return NextResponse.json({ error: "Add at least one store link for an artist that already has music live in stores." }, { status: 400 });
    }

    if (spotifyUrl && !payload.spotifyArtistId) {
      return NextResponse.json({ error: "Spotify artist verification is required when a Spotify URL is provided." }, { status: 400 });
    }

    if (spotifyUrl && payload.confirmedSpotifyName && payload.confirmedSpotifyName !== name) {
      return NextResponse.json({ error: "Artist name must match the verified Spotify artist." }, { status: 400 });
    }

    const profile = await createArtistProfile({
      userId: result.user.id,
      name,
      spotifyArtistId: spotifyUrl ? payload.spotifyArtistId ?? null : null,
      spotifyUrl: spotifyUrl || null,
      appleArtistId: appleUrl ? payload.appleArtistId ?? parseAppleArtistId(appleUrl) : null,
      appleUrl: appleUrl || null,
      instagramUrl: payload.instagramUrl ? normalizeInstagramUrl(payload.instagramUrl) : null,
      youtubeUrl: payload.youtubeUrl?.trim() || null,
      imageUrl: payload.imageUrl?.trim() || avatarDataUrl(name),
      followers: spotifyUrl ? payload.followers ?? null : null,
      isLinked,
      isProducer: payload.isProducer,
      producerArtistName: payload.isProducer ? payload.producerArtistName?.trim() || payload.name?.trim() || null : null, producerLegalName: payload.isProducer ? payload.producerLegalName?.trim() || null : null,
    });

    if (payload.isProducer) {
      const party = await ensureClaimedContributorParty(result.user.id, name);
      await prisma.artistCard.update({ where: { id: profile.id }, data: { contributorPartyId: party.id } });
    }

    if (spotifyUrl) {
      try {
        const photo = await refreshSpotifyArtistPhoto(profile.id);
        if (photo.imageUrl) profile.imageUrl = photo.imageUrl;
      } catch { /* Daily refresh retries without preventing profile creation. */ }
    }

    return NextResponse.json({ profile, ...(await usage(result.user.id)) }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2002') return NextResponse.json({ error: 'An artist with this name is already saved. Select the existing artist profile.' }, { status: 409 });
    const message = error instanceof Error ? error.message : "Could not create artist profile.";
    return NextResponse.json({ error: message }, { status: (error as { status?: number })?.status ?? 400 });
  }
}



// vercel trigger

// vercel trigger 2
