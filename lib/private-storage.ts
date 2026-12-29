import {assertMasterIdentity,verifyAgreementBytes} from "./beat-delivery-identity";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { beatAssetRelativePath, finalRelativePath, localStorageProvider } from "@/lib/storage-service";
import { CANONICAL_HOSTINGER_STORAGE_ROOT, managedStorageRoot } from "@/lib/hostinger-storage";
import { verifyArtworkIntegrity, verifyAudioIntegrity } from "@/lib/media-integrity";
import { normalizeUploadMime } from "@/lib/upload-mime";
import {canDeliverBeatFile} from './beat-licence-terms';

export type PrivateAssetType = "private_support_screenshot" | "private_team_attachment" | "private_audio_master" | "private_studio_source" | "private_studio_delivery" | "private_beat_deliverable" | "private_beat_license" | "private_cover_licence" | "private_ownership_proof" | "private_ai_receipt" | "private_royalty_statement" | "private_payout_report" | "private_payout_proof" | "private_kyc_document" | "private_unreleased_artwork";
export type PrivateUploadInput = { ownerUserId: number; ownerName?: string; releaseId?: number; beatPurchaseId?: number; beatId?: number; beatTitle?: string; assetType: PrivateAssetType; fileName: string; mimeType: string; bytes: Buffer; retentionUntil?: Date };
export type AuthorizedReadInput = { assetId: number; requesterUserId: number; isAdmin: boolean; range?: string | null };
export type StoredPrivateAsset = { id: number; downloadPath: string; checksum: string; byteSize: number };

export interface PrivateStorageAdapter {
  upload(input: PrivateUploadInput): Promise<StoredPrivateAsset>;
  createAuthorizedRead(input: AuthorizedReadInput): Promise<{ bytes: Buffer; mimeType: string; fileName: string; contentRange?: string | null; contentLength?: string | null }>;
  delete(input: { assetId: number; requesterUserId: number; isAdmin: boolean }): Promise<void>;
}

const policies: Record<PrivateAssetType, { max: number; mime: string[] }> = {
  private_support_screenshot: { max: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  private_team_attachment: { max: 25 * 1024 * 1024, mime: ["application/pdf", "image/jpeg", "image/png", "text/plain", "text/csv", "audio/mpeg", "audio/wav", "audio/x-wav", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"] },
  private_audio_master: { max: 500 * 1024 * 1024, mime: ["audio/wav", "audio/x-wav", "audio/mpeg"] },
  private_studio_source: { max: 2 * 1024 * 1024 * 1024, mime: ["audio/wav", "audio/x-wav", "audio/flac", "audio/mpeg", "application/zip"] },
  private_studio_delivery: { max: 500 * 1024 * 1024, mime: ["audio/wav", "audio/x-wav", "audio/flac", "audio/mpeg", "application/zip"] },
  private_beat_deliverable: { max: 500 * 1024 * 1024, mime: ["audio/wav", "audio/x-wav", "audio/flac", "audio/mpeg", "application/zip"] },
  private_beat_license: { max: 20 * 1024 * 1024, mime: ["application/pdf"] },
  private_unreleased_artwork: { max: 20 * 1024 * 1024, mime: ["image/jpeg"] },
  private_cover_licence: { max: 20 * 1024 * 1024, mime: ["application/pdf", "image/jpeg", "image/png"] },
  private_ownership_proof: { max: 10 * 1024 * 1024, mime: ["application/pdf"] },
  private_ai_receipt: { max: 10 * 1024 * 1024, mime: ["application/pdf"] },
  private_royalty_statement: { max: 50 * 1024 * 1024, mime: ["text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf"] },
  private_payout_report: { max: 50 * 1024 * 1024, mime: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/pdf"] },
  private_payout_proof: { max: 20 * 1024 * 1024, mime: ["application/pdf", "image/jpeg", "image/png"] },
  private_kyc_document: { max: 20 * 1024 * 1024, mime: ["application/pdf", "image/jpeg", "image/png"] }
};

export function privateStorageRootPath() {
  const root = managedStorageRoot();
  const publicRoot = path.resolve("public");
  if (root === publicRoot || root.startsWith(`${publicRoot}${path.sep}`)) throw new Error("Private storage must not be inside the public directory.");
  return root;
}

function privateStorageCandidateRoots() {
  const configured = [CANONICAL_HOSTINGER_STORAGE_ROOT, process.env.HYMN_STORAGE_ROOT, process.env.PRIVATE_STORAGE_ROOT]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));
  const legacy = (process.env.HYMN_LEGACY_STORAGE_ROOTS || "").split(";").map((value) => value.trim()).filter(Boolean);
  return [...new Set([...configured, ...legacy].map((value) => path.resolve(/* turbopackIgnore: true */ value)))];
}

/** For already-authorized streaming routes; never accepts a client-supplied path. */
export async function openPrivateAssetAudio(asset: { objectKey: string; relativePath?: string | null; byteSize: number }) {
  for (const root of privateStorageCandidateRoots()) {
    for (const key of [...new Set([asset.relativePath, asset.objectKey].filter((value): value is string => Boolean(value)))]) {
      const target = path.resolve(/* turbopackIgnore: true */ root, key);
      if (!target.startsWith(`${root}${path.sep}`)) continue;
      const file = await fs.open(target, "r").catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (!file) continue;
      const stat = await file.stat().catch(async error => { await file.close(); throw error; });
      if (!stat.isFile() || stat.size !== asset.byteSize) { await file.close(); throw new Error("Stored asset size does not match its record."); }
      return file;
    }
  }
  throw Object.assign(new Error("Stored audio is unavailable."), { code: "ENOENT" });
}

export class AudioRangeNotSatisfiableError extends Error {
  constructor(readonly size: number) { super("Requested audio range is unavailable."); }
}

export function audioByteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size < 1) throw new AudioRangeNotSatisfiableError(size);
  const suffix = !match[1];
  const start = suffix ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const requestedEnd = suffix || !match[2] ? size - 1 : Number(match[2]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start >= size || requestedEnd < start || (suffix && Number(match[2]) < 1)) throw new AudioRangeNotSatisfiableError(size);
  const end = Math.min(requestedEnd, size - 1, start + 1024 * 1024 - 1);
  return { start, end, header: `bytes=${start}-${end}`, contentRange: `bytes ${start}-${end}/${size}` };
}

async function readLocalAsset(objectKey: string, relativePath?: string | null, range?: { start: number; end: number }, expectedSize?: number) {
  const keys = [...new Set([objectKey, relativePath].filter((value): value is string => Boolean(value)))];
  let missing: NodeJS.ErrnoException | null = null;
  for (const root of privateStorageCandidateRoots()) {
    for (const key of keys) {
      const target = path.resolve(/* turbopackIgnore: true */ root, key);
      if (target === root || !target.startsWith(`${root}${path.sep}`)) continue;
      try {
        if (!range) return await fs.readFile(target);
        const handle = await fs.open(target, "r");
        try {
          if ((await handle.stat()).size !== expectedSize) throw new Error("Stored asset size does not match its record.");
          const bytes = Buffer.alloc(range.end - range.start + 1);
          let offset = 0;
          while (offset < bytes.length) {
            const read = await handle.read(bytes, offset, bytes.length - offset, range.start + offset);
            if (!read.bytesRead) throw new Error("Stored audio ended before the requested range.");
            offset += read.bytesRead;
          }
          return bytes;
        } finally { await handle.close(); }
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        missing = error as NodeJS.ErrnoException;
      }
    }
  }
  throw missing ?? Object.assign(new Error("Stored asset file is missing."), { code: "ENOENT" });
}

function hasValidAudioMagic(mime: string, bytes: Buffer) {
  if (mime === "audio/wav" || mime === "audio/x-wav") return bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WAVE";
  if (mime === "audio/flac") return bytes.subarray(0, 4).toString() === "fLaC";
  if (mime === "audio/mpeg") return bytes.subarray(0, 3).toString() === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
  return true;
}

export function readImageDimensions(mime: string, bytes: Buffer) {
  if (mime === "image/png" && bytes.length >= 24) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      const length = bytes.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
      if (length < 2) break;
      offset += 2 + length;
    }
  }
  if (mime === "image/webp" && bytes.length >= 30 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") {
    const kind = bytes.subarray(12, 16).toString();
    if (kind === "VP8X") return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  }
  return null;
}

export function validatePrivateUpload(input: PrivateUploadInput) {
  const policy = policies[input.assetType];
  if (!policy.mime.includes(input.mimeType)) throw new Error("Unsupported private asset MIME type.");
  if (input.bytes.length < 1 || input.bytes.length > policy.max) throw new Error("Private asset size is invalid.");
  const requestedName = input.fileName?.trim() || "";
  // A storage key is generated independently, but rejecting path syntax and
  // executable double extensions keeps the filename shown to users/auditors
  // unambiguous and prevents content-disposition confusion downstream.
  if (!requestedName || /[\\/]|\.\./.test(requestedName) || /\.(?:ade|adp|app|bat|cmd|com|cpl|exe|hta|inf|ins|jar|js|jse|lnk|msc|msi|msp|pif|ps1|reg|scr|sct|sh|vb|vbe|vbs|wsf|wsh)\./i.test(requestedName)) {
    throw new Error("Private asset filename is invalid.");
  }
  let base = path.basename(input.fileName || "unnamed_file").replace(/\\/g, "/").split("/").pop() || "asset";
  if (base.includes("..")) base = base.replace(/\.\./g, "");
  const extIndex = base.lastIndexOf(".");
  if (extIndex !== -1 && extIndex > 0) {
    const namePart = base.slice(0, extIndex).replace(/\./g, "_");
    base = `${namePart}${base.slice(extIndex)}`;
  }
  const magic = input.bytes.subarray(0, 12);
  const teamText = input.assetType === "private_team_attachment" && ["text/plain", "text/csv"].includes(input.mimeType);
  if (teamText) { try { new TextDecoder("utf-8", { fatal: true }).decode(input.bytes); } catch { throw new Error("Text attachments must use UTF-8."); } if (input.bytes.includes(0)) throw new Error("Text attachment contains binary data."); }
  const validMagic = teamText || (input.assetType === "private_team_attachment" && input.mimeType.includes("wordprocessingml") ? magic.subarray(0, 2).toString() === "PK" : input.mimeType === "application/pdf" ? magic.subarray(0, 4).toString() === "%PDF" : input.mimeType === "image/png" ? magic.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) : input.mimeType === "image/jpeg" ? magic.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) : input.mimeType === "image/webp" ? magic.subarray(0, 4).toString() === "RIFF" && input.bytes.subarray(8, 12).toString() === "WEBP" : input.mimeType === "application/zip" || input.mimeType.includes("spreadsheetml") ? magic.subarray(0, 2).toString() === "PK" : hasValidAudioMagic(input.mimeType, input.bytes));
  if (!validMagic) throw new Error("File content does not match its MIME type.");
  if (input.assetType === "private_unreleased_artwork") {
    if (input.mimeType !== "image/jpeg" || !/\.(jpe?g)$/i.test(input.fileName)) throw new Error("Artwork must be a JPG/JPEG file.");
    const dimensions = readImageDimensions(input.mimeType, input.bytes);
    if (!dimensions) throw new Error("Artwork dimensions could not be verified.");
    if (dimensions.width !== dimensions.height) throw new Error("Artwork must be a perfect square.");
    if (dimensions.width < 3000 || dimensions.height < 3000) throw new Error("Artwork must be at least 3000 x 3000 pixels.");
  }
  return base.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export const localPrivateStorage: PrivateStorageAdapter = {
  async upload(input) {
    input = { ...input, mimeType: normalizeUploadMime(input.mimeType, input.fileName) };
    const safeFilename = validatePrivateUpload(input);
    if (input.assetType === "private_audio_master") await verifyAudioIntegrity(input.bytes, input.mimeType);
    if (input.assetType === "private_unreleased_artwork") await verifyArtworkIntegrity(input.bytes);
    const checksum = crypto.createHash("sha256").update(input.bytes).digest("hex");

    const category = input.assetType === "private_unreleased_artwork" ? "RELEASE_COVER_ART" : input.assetType === "private_audio_master" ? "TRACK_AUDIO_MASTER" : input.releaseId ? "RELEASE_DOCUMENT" : null;
    const canonicalRelativePath = input.assetType === "private_beat_deliverable" && input.beatId && input.beatTitle
      ? beatAssetRelativePath({ producerName: input.ownerName || `Producer ${input.ownerUserId}`, producerId: input.ownerUserId, beatTitle: input.beatTitle, beatId: input.beatId, assetName: "Master Audio", originalFilename: input.fileName, mimeType: input.mimeType })
      : input.releaseId && category
        ? await finalRelativePath({ releaseId: input.releaseId, trackId: null, clientTrackId: null, assetCategory: category, originalFilename: input.fileName, mimeType: input.mimeType })
        : null;
    let objectKey = canonicalRelativePath || `${input.ownerUserId}/${crypto.randomUUID()}`;
    if (canonicalRelativePath) {
      const extension = path.extname(canonicalRelativePath);
      const base = canonicalRelativePath.slice(0, -extension.length);
      try { await localStorageProvider.write(objectKey, input.bytes); }
      catch (error) {
        if (!(error && typeof error === "object" && "code" in error && error.code === "EEXIST")) throw error;
        objectKey = `${base}-${crypto.randomUUID()}${extension}`;
        await localStorageProvider.write(objectKey, input.bytes);
      }
    }
    const fullPath = path.resolve(/* turbopackIgnore: true */ privateStorageRootPath(), objectKey);
    if (!fullPath.startsWith(`${privateStorageRootPath()}${path.sep}`)) throw new Error("Unsafe storage path.");
    if (!canonicalRelativePath) { await fs.mkdir(path.dirname(fullPath), { recursive: true }); await fs.writeFile(fullPath, input.bytes, { flag: "wx" }); }
    const asset = await prisma.storedAsset.create({ data: { ownerUserId: input.ownerUserId, releaseId: input.releaseId, beatPurchaseId: input.beatPurchaseId, beatId: input.beatId, assetType: input.assetType, storageProvider: canonicalRelativePath ? "LOCAL" : "private_local", storageRoot: canonicalRelativePath ? "HYMN_STORAGE_ROOT" : null, relativePath: canonicalRelativePath ? objectKey : null, storedFilename: canonicalRelativePath ? path.basename(objectKey) : null, category: input.beatId ? "BEAT_MASTER_AUDIO" : category, entityType: input.releaseId ? "RELEASE" : input.beatId ? "BEAT" : null, entityId: String(input.releaseId || input.beatId || input.beatPurchaseId || input.ownerUserId), objectKey, originalFilename: input.fileName, safeFilename, mimeType: input.mimeType, byteSize: input.bytes.length, checksum, accessClassification: "private", retentionUntil: input.retentionUntil } }).catch(async error => {
      await fs.unlink(fullPath).catch(() => undefined);
      throw error;
    });
    return { id: asset.id, downloadPath: `/api/assets/${asset.id}/download?filename=${encodeURIComponent(safeFilename)}`, checksum, byteSize: input.bytes.length };
  },
  async createAuthorizedRead(input) {
    if (!input.isAdmin) {
      const account = await prisma.user.findUnique({ where: { id: input.requesterUserId }, select: { status: true } });
      if (!account || account.status !== "ACTIVE") throw new Error("Forbidden.");
    }
    const asset = await prisma.storedAsset.findUnique({ where: { id: input.assetId }, include: { studioFile: { include: { order: { include: { engineerParty: { select: { claimedByUserId: true } } } } } } } });
    if (!asset || asset.deletedAt || (asset.retentionUntil && asset.retentionUntil <= new Date())) throw new Error("Asset is unavailable.");
    if(!input.isAdmin&&asset.assetType==='private_beat_license'){
      const entitlement=asset.beatPurchaseId?await prisma.beatPurchase.findFirst({where:{id:asset.beatPurchaseId,userId:input.requesterUserId,hasAccess:true},select:{id:true}}):null;
      if(!entitlement)throw new Error('Forbidden.');
    }
    if (!input.isAdmin && asset.ownerUserId !== input.requesterUserId) {
      const purchases = asset.assetType === "private_beat_deliverable" && asset.beatId ? await prisma.beatPurchase.findMany({ where: { beatId: asset.beatId, userId: input.requesterUserId, hasAccess: true },select:{id:true,userId:true,beatId:true,licenseType:true,licenseTermsSnapshot:true,beat:{select:{userId:true}}} }) : [];
      let purchased=purchases.some(p=>{try{assertMasterIdentity(p,p.beat.userId,asset);return canDeliverBeatFile(p.licenseType,asset.mimeType);}catch{return false;}});
      if(asset.assetType==="private_beat_deliverable"&&asset.entityType==="BEAT_PURCHASE"){const p=await prisma.beatPurchase.findFirst({where:{id:Number(asset.entityId),userId:input.requesterUserId,hasAccess:true},include:{beat:{select:{userId:true}}}});if(p)try{assertMasterIdentity(p,p.beat.userId,asset);purchased=canDeliverBeatFile(p.licenseType,asset.mimeType);}catch{/* Deny mismatched requested files. */}}
      const studioParticipant = asset.studioFile && (asset.studioFile.order.customerId === input.requesterUserId || asset.studioFile.order.engineerParty.claimedByUserId === input.requesterUserId);
      if (!purchased && !studioParticipant) throw new Error("Forbidden.");
    }
    const audioRange = input.range && asset.mimeType.startsWith("audio/") ? audioByteRange(input.range, asset.byteSize) : null;
    const bytes = await readLocalAsset(asset.relativePath || asset.objectKey, asset.relativePath, audioRange ?? undefined, asset.byteSize);
    if (!audioRange && crypto.createHash("sha256").update(bytes).digest("hex") !== asset.checksum) throw new Error("Stored private asset failed its SHA-256 integrity check.");
    if(!input.isAdmin&&asset.assetType==="private_beat_license"&&asset.beatPurchaseId){const p=await prisma.beatPurchase.findUniqueOrThrow({where:{id:asset.beatPurchaseId}});await verifyAgreementBytes(bytes,p);}
    return { bytes, mimeType: asset.mimeType, fileName: asset.safeFilename, contentRange: audioRange?.contentRange, contentLength: audioRange ? String(bytes.length) : undefined };
  },
  async delete(input) {
    const asset = await prisma.storedAsset.findUnique({ where: { id: input.assetId } });
    if (!asset || (!input.isAdmin && asset.ownerUserId !== input.requesterUserId)) throw new Error("Forbidden.");
    if (asset.assetType === 'private_kyc_document' && await prisma.payoutVerification.count({ where: { OR: [{ identityAssetId: asset.id }, { beneficiaryAssetId: asset.id }], status: { in: ['submitted', 'verified'] } } })) throw new Error('This document is retained as verification evidence. Contact HYMN to request a privacy review.');
    await prisma.storedAsset.update({ where: { id: asset.id }, data: { deletedAt: new Date(), uploadStatus: "deleted" } });
    const root = privateStorageRootPath();
    const target = path.resolve(/* turbopackIgnore: true */ root, asset.relativePath || asset.objectKey);
    if (target.startsWith(`${root}${path.sep}`)) await fs.unlink(target).catch(() => undefined);
  }
};
// vercel trigger 10
