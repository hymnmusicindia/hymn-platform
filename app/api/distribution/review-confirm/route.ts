import { assertReleaseArtistVerification, ArtistVerificationError } from '@/lib/release-artist-verification';
import { requireCurrentPolicyAcceptance } from "@/lib/policy-agreement";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { releaseReviewSnapshotHash } from "@/lib/release-review-snapshot";
import { getDetailedReleaseById } from "@/lib/distribution-db";
import { validateReleaseForDireNote } from "@/lib/direnote-readiness";
import { findReleaseIdentifierConflicts } from "@/lib/release-identifier-conflicts";

function issueArtistName(payload: unknown, field: string) {
  if (!field.endsWith('.instagram_url')) return undefined;
  let value = payload;
  for (const key of field.split('.').slice(0, -1)) {
    if (!value || typeof value !== 'object') return undefined;
    value = Reflect.get(value, key);
  }
  return value && typeof value === 'object' && typeof Reflect.get(value, 'name') === 'string' ? Reflect.get(value, 'name') as string : undefined;
}

export async function POST(request: Request) {
  const auth = await requireUser(); if ("error" in auth) return auth.error;
  const policyGate = await requireCurrentPolicyAcceptance(auth.user.id);
  if (policyGate) return policyGate;
  const body = await request.json().catch(() => ({}));
  const releaseId = Number(body.releaseId);
  if (!Number.isInteger(releaseId)) return NextResponse.json({ error: "A release is required." }, { status: 400 });
  const release = await prisma.release.findFirst({ where: { id: releaseId, userId: auth.user.id, status: "DRAFT" }, select: { id: true } });
  if (!release) return NextResponse.json({ error: "Draft release not found." }, { status: 404 });
  const detailed = await getDetailedReleaseById(releaseId);
  if (!detailed || detailed.userId !== auth.user.id) return NextResponse.json({ error: "Draft release not found." }, { status: 404 });
  try { await assertReleaseArtistVerification(auth.user.id, releaseId, undefined, true); }
  catch (error) { if (error instanceof ArtistVerificationError) return NextResponse.json({ error: error.message, code: error.artistName ? 'ARTIST_INSTAGRAM_REQUIRED' : 'ARTIST_PROFILE_CONFIRMATION_REQUIRED', ...(error.artistName ? { errors: [{ field: 'artists.instagram_url', message: error.message, artistName: error.artistName }] } : {}) }, { status: 409 }); throw error; }
  const validation = await validateReleaseForDireNote(detailed);
  const identifierConflicts = await findReleaseIdentifierConflicts({ releaseId, upc: detailed.upcCode, tracks: (detailed.tracks ?? []).map(track => ({ id: track.id, trackNumber: track.trackNumber, isrc: track.isrc, audioUrl: track.audioUrl })) });
  if (!validation.ready || identifierConflicts.length) return NextResponse.json({
    error: "Fix the release validation errors before payment.",
    code: "RELEASE_VALIDATION_FAILED",
    errors: [...validation.issues.map(issue => ({ code: issue.field.toUpperCase().replace(/[^A-Z0-9]+/g, "_"), scope: issue.field.startsWith("tracks.") ? "track" : "release", field: issue.field, message: issue.message, artistName: issueArtistName(validation.payload, issue.field) })), ...identifierConflicts.map(issue => ({ ...issue, scope: issue.field.startsWith("tracks.") ? "track" : "release" }))],
    warnings: validation.warnings
  }, { status: 422 });
  const metadataHash = await releaseReviewSnapshotHash(releaseId, auth.user.id);
  if (!metadataHash) return NextResponse.json({ error: "Draft release not found." }, { status: 404 });
  const confirmedAt = new Date();
  const updated = await prisma.release.update({ where: { id: releaseId }, data: { reviewConfirmedAt: confirmedAt, reviewConfirmedBy: auth.user.id, reviewMetadataHash: metadataHash } });
  return NextResponse.json({ confirmedAt: confirmedAt.toISOString(), metadataHash, updatedAt: updated.updatedAt.toISOString() });
}
