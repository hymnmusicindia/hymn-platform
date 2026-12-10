import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { archiveArtistProfile, updateArtistProfile } from "@/lib/db";
import { parseAppleArtistId, parseSpotifyArtistId } from "@/lib/spotify";
import { artistProfileUpdateSchema, normalizeInstagramUrl } from "@/lib/validation";
import { refreshSpotifyArtistPhoto } from "@/lib/spotify-artist-photos";
import { recordId } from "@/lib/record-id";
import { prisma } from "@/lib/prisma";

function profileId(params: { id: string }) {
  return recordId(params.id);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const result = await requireUser();
  if ("error" in result) return result.error;
  const id = profileId(await params);
  if (!id) return NextResponse.json({ error: "Invalid artist profile." }, { status: 400 });
  try {
    const payload = artistProfileUpdateSchema.parse(await request.json());
    const linkFields = ["spotifyUrl", "appleUrl", "instagramUrl", "youtubeUrl"] as const;
    const hasLinkFields = linkFields.some(key => Object.prototype.hasOwnProperty.call(payload, key));
    let isProfileLinkEdit = false;
    if (hasLinkFields) {
      const card = await prisma.artistCard.findFirst({ where: { id, userId: result.user.id, archivedAt: null }, select: { id: true, spotifyProfileUrl: true, appleMusicProfileUrl: true, instagramUrl: true, youtubeUrl: true } });
      if (!card) return NextResponse.json({ error: "Artist profile not found." }, { status: 404 });
      const requested = {
        spotify: payload.spotifyUrl !== undefined ? payload.spotifyUrl.trim() ? `https://open.spotify.com/artist/${parseSpotifyArtistId(payload.spotifyUrl)}` : null : card.spotifyProfileUrl,
        apple: payload.appleUrl !== undefined ? payload.appleUrl.trim() ? `https://music.apple.com/artist/${parseAppleArtistId(payload.appleUrl)}` : null : card.appleMusicProfileUrl,
        instagram: payload.instagramUrl !== undefined ? payload.instagramUrl.trim() ? normalizeInstagramUrl(payload.instagramUrl) : null : card.instagramUrl,
        youtube: payload.youtubeUrl !== undefined ? payload.youtubeUrl.trim() || null : card.youtubeUrl,
      };
      isProfileLinkEdit = requested.spotify !== card.spotifyProfileUrl || requested.apple !== card.appleMusicProfileUrl || requested.instagram !== card.instagramUrl || requested.youtube !== card.youtubeUrl;
    }
    if (payload.instagramUrl !== undefined && payload.instagramUrl.trim() && !/^(?:@?[A-Za-z0-9._]{1,30}|https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?(?:[?#].*)?)$/i.test(payload.instagramUrl.trim())) return NextResponse.json({ error: 'Enter a valid Instagram profile link or @handle.', field: 'instagramUrl' }, { status: 400 });
    const patch = {
      ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
      ...(payload.hasLiveMusic !== undefined ? { isLinked: Boolean(payload.hasLiveMusic) } : {}),
      ...(payload.spotifyUrl !== undefined ? { spotifyUrl: payload.spotifyUrl.trim(), spotifyArtistId: payload.spotifyUrl.trim() ? parseSpotifyArtistId(payload.spotifyUrl) : null } : {}),
      ...(payload.appleUrl !== undefined ? { appleUrl: payload.appleUrl.trim() || null, appleArtistId: payload.appleUrl ? (payload.appleArtistId ?? parseAppleArtistId(payload.appleUrl)) : null } : {}),
      ...(payload.instagramUrl !== undefined ? { instagramUrl: payload.instagramUrl.trim() ? normalizeInstagramUrl(payload.instagramUrl) : null } : {}),
      ...(payload.youtubeUrl !== undefined ? { youtubeUrl: payload.youtubeUrl.trim() || null } : {}),
      ...(payload.isProducer !== undefined ? {
        isProducer: payload.isProducer,
        producerArtistName: payload.isProducer ? payload.producerArtistName?.trim() || payload.name?.trim() || null : null,
        ...(!payload.isProducer ? { producerLegalName: null } : payload.producerLegalName !== undefined ? { producerLegalName: payload.producerLegalName.trim() || null } : {})
      } : {})
    };
    const profile = await updateArtistProfile(result.user.id, id, patch, { profileLinksEdit: isProfileLinkEdit });
    if (!profile) return NextResponse.json({ error: "Artist profile not found." }, { status: 404 });
    if (payload.spotifyUrl) {
      try {
        const photo = await refreshSpotifyArtistPhoto(id);
        if (photo.imageUrl) profile.imageUrl = photo.imageUrl;
      } catch { /* Keep the existing photo and retry from the daily job. */ }
    }
    return NextResponse.json({ profile });
  } catch (error) {
    const status = (error as { status?: number })?.status ?? 400;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update artist profile." }, { status });
  }
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const result = await requireUser();
  if ("error" in result) return result.error;
  const id = profileId(await params);
  if (!id) return NextResponse.json({ error: "Invalid artist profile." }, { status: 400 });
  const archived = await archiveArtistProfile(result.user.id, id);
  if (!archived) return NextResponse.json({ error: "Artist profile not found." }, { status: 404 });
  return NextResponse.json({ success: true });
}

// vercel trigger
