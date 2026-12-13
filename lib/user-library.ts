import 'server-only';
import { prisma } from './prisma';
import type { LibraryAsset, LibraryAgreement } from './user-library-types';

export async function getLibraryAssets(userId: number): Promise<LibraryAsset[]> {
  const assets = await prisma.storedAsset.findMany({
    where: { ownerUserId: userId, assetType: 'private_audio_master', uploadStatus: 'ready', deletedAt: null, category: 'TRACK_AUDIO_MASTER' },
    select: { id: true, originalFilename: true, safeFilename: true, mimeType: true, byteSize: true, createdAt: true, release: { select: { status: true, artworkUrl: true } }, releaseAssetLinks: { select: { release: { select: { status: true, artworkUrl: true } } }, orderBy: { createdAt: 'desc' }, take: 10 } },
    orderBy: { createdAt: 'desc' },
  });
  const active = new Set(['LIVE', 'DISTRIBUTED', 'IN_REVIEW', 'SUBMITTED', 'UNDER_REVIEW', 'AWAITING_REVIEW']);
  return assets.map(asset => {
    const linked = asset.release?.artworkUrl ? asset.release : asset.releaseAssetLinks.find(link => Boolean(link.release.artworkUrl))?.release;
    return { id: asset.id, originalFilename: asset.originalFilename, safeFilename: asset.safeFilename, mimeType: asset.mimeType, byteSize: asset.byteSize, createdAt: asset.createdAt.toISOString(), audioUrl: `/api/assets/${asset.id}/download?filename=${encodeURIComponent(asset.safeFilename)}`, released: Boolean(asset.release && active.has(asset.release.status)) || asset.releaseAssetLinks.some(link => active.has(link.release.status)), coverArtUrl: linked && active.has(linked.status) ? linked.artworkUrl : null };
  });
}

/** Paid document snapshots are already durable; expose them in the account cloud library without duplicating PDFs. */
export async function getLibraryAgreements(userId:number):Promise<LibraryAgreement[]> {
  const rows=await prisma.agreementStudioRequest.findMany({where:{userId,paymentStatus:'PAID',documents:{some:{}}},select:{id:true,input:true,documents:{orderBy:{number:'desc'},take:1,select:{number:true,createdAt:true,document:true}}},orderBy:{updatedAt:'desc'}});
  return rows.flatMap(row=>{const latest=row.documents[0];if(!latest)return[];const input=row.input as {workTitle?:unknown};return[{id:row.id,title:typeof input.workTitle==='string'?input.workTitle:'HYMN agreement',version:latest.number,createdAt:latest.createdAt.toISOString(),downloadUrl:`/api/agreements/${row.id}/pdf?version=${latest.number}`}];});
}
