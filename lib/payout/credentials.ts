import { assertWalletCurrency } from "../wallet-currency";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { logAuditEvent } from "@/lib/audit-log";

function encryptionKey() {
  const source = process.env.PAYOUT_ENCRYPTION_KEY?.trim();
  if (!source && process.env.NODE_ENV === "production") throw new Error("PAYOUT_ENCRYPTION_KEY is required in production.");
  return createHash("sha256").update(source || "local-development-only-key").digest();
}

function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptPayoutSecret(payload: string) {
  const [iv, tag, encrypted] = payload.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

function maskAccount(value: string) { return `•••• ${value.slice(-4)}`; }
function maskUpi(value: string) { const [name, provider] = value.split("@"); return `${name.slice(0, 2)}•••@${provider || "upi"}`; }
function maskIfsc(value: string) { return `${value.slice(0, 4)}•••${value.slice(-2)}`; }

export async function getPayoutCredential(userId: number) {
  const row = await (prisma as any).payoutCredential.findUnique({ where: { userId } });
  if (!row) return { status: "missing" as const, method: null, upiIdMasked: null, accountHolderName: null, bankAccountMasked: null, ifscMasked: null, updatedAt: null };
  return { status: row.status, method: row.method, upiIdMasked: row.upiIdMasked, accountHolderName: row.accountHolderName, bankAccountMasked: row.bankAccountMasked, ifscMasked: row.ifscMasked, updatedAt: row.updatedAt.toISOString(), rejectionReason: row.rejectionReason, nextStep: row.status === 'verified' ? 'Your verified payout setup is ready across HYMN.' : row.status === 'changes_requested' || row.status === 'rejected' ? row.rejectionReason || 'Review and update your payout details.' : 'Your details are saved. HYMN will notify you when verification is complete.' };
}

export async function savePayoutCredential(userId: number, input: { method: "UPI" | "BANK"; legalName?: string; country?: string; taxResidency?: string; upiId?: string; accountHolderName?: string; bankAccountNumber?: string; ifsc?: string; taxInfo?: string }) {
  if (!['UPI', 'BANK'].includes(input.method)) throw new Error("Choose UPI or Bank Transfer.");
  const upi = input.upiId?.trim().toLowerCase();
  const account = input.bankAccountNumber?.replace(/\s+/g, "");
  const holder = input.accountHolderName?.trim();
  const ifsc = input.ifsc?.trim().toUpperCase();
  const legalName = input.legalName?.trim(); const country = input.country?.trim().toUpperCase();
  if ([input.legalName, input.accountHolderName, input.taxInfo, input.taxResidency].some(value => value && value.length > 200)) throw new Error('Keep identity fields under 200 characters.');
  if (!legalName || legalName.length < 2 || !country || !/^[A-Z]{2}$/.test(country)) throw new Error("Legal name and two-letter country are required for manual verification.");
  if (input.method === "UPI" && (!upi || !/^[\w.-]{2,}@[\w.-]{2,}$/.test(upi))) throw new Error("Enter a valid UPI ID.");
  if (input.method === "BANK" && (!holder || !account || !/^\d{6,20}$/.test(account) || !ifsc || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))) throw new Error("Enter valid account holder, account number, and IFSC details.");
  const existing = await (prisma as any).payoutCredential.findUnique({ where: { userId } });
  const data = input.method === "UPI" ? {
    method: "UPI", upiIdMasked: maskUpi(upi!), upiIdEncrypted: encrypt(upi!), accountHolderName: null,
    bankAccountMasked: null, bankAccountEncrypted: null, ifscMasked: null, ifscEncrypted: null,
    taxInfoEncrypted: input.taxInfo?.trim() ? encrypt(input.taxInfo.trim()) : null, legalName, country, taxResidency: input.taxResidency?.trim() || null, panLastFour: input.taxInfo?.trim().slice(-4) || null, status: "submitted", rejectionReason: null, verifiedAt: null, verifiedByAdminId: null
  } : {
    method: "BANK", upiIdMasked: null, upiIdEncrypted: null, accountHolderName: holder!,
    bankAccountMasked: maskAccount(account!), bankAccountEncrypted: encrypt(account!), ifscMasked: maskIfsc(ifsc!), ifscEncrypted: encrypt(ifsc!),
    taxInfoEncrypted: input.taxInfo?.trim() ? encrypt(input.taxInfo.trim()) : null, legalName, country, taxResidency: input.taxResidency?.trim() || null, panLastFour: input.taxInfo?.trim().slice(-4) || null, status: "submitted", rejectionReason: null, verifiedAt: null, verifiedByAdminId: null
  };
  const saved = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.payoutCredential.findUnique({ where: { userId } });
    const secretEquals = (encrypted: string | null, plain: string | null | undefined) => (encrypted ? decryptPayoutSecret(encrypted) : '') === (plain || '');
    // Re-saving identical details is safe: preserve the verification and avoid duplicate reviews.
    if (current && current.method === input.method && current.legalName === legalName && current.country === country && (current.taxResidency || '') === (input.taxResidency?.trim() || '') && secretEquals(current.taxInfoEncrypted, input.taxInfo?.trim()) && (input.method === 'UPI' ? secretEquals(current.upiIdEncrypted, upi) : current.accountHolderName === holder && secretEquals(current.bankAccountEncrypted, account) && secretEquals(current.ifscEncrypted, ifsc))) return current;
    const profile = await tx.payoutCredential.upsert({ where: { userId }, create: { userId, ...data }, update: data });
    await tx.payoutVerification.updateMany({ where: { userId }, data: { status: 'draft', consentAt: null, credentialUpdatedAt: null } });
    await tx.notification.create({ data: { userId, title: current ? 'Payout details changed' : 'Payout details saved', body: current ? 'Your payout details were updated and need verification before withdrawals. If you did not make this change, contact HYMN support.' : 'Your payout details are saved for verification. You can track progress in Earnings & payouts.', href: '/payout', type: 'payout' } });
    return profile;
  });
  await logAuditEvent({ actorType: "user", actorId: userId, entityType: "payout_credential", entityId: saved.id, action: existing ? "payout_credential.updated" : "payout_credential.created", oldValue: existing ? { method: existing.method, status: existing.status } : null, newValue: { method: saved.method, status: saved.status } });
  return getPayoutCredential(userId);
}

export async function releaseVerifiedPayoutEarnings(userId: number, transaction?: Prisma.TransactionClient) {
  const execute = async (tx: Prisma.TransactionClient) => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const profile = await tx.payoutCredential.findUnique({ where: { userId } });
    if (!profile || profile.status !== "verified") throw new Error("Verified payout profile required.");
    const held = await tx.splitEarningLineItem.findMany({ where: { recipientUserId: userId, status: "pending_payout_details" } });
    for (const candidate of held) {
      await tx.$queryRaw`SELECT id FROM split_earning_line_items WHERE id = ${candidate.id} FOR UPDATE`;
      const earning = await tx.splitEarningLineItem.findUniqueOrThrow({ where: { id: candidate.id } });
      if (earning.status !== "pending_payout_details") continue;
      await assertWalletCurrency(tx, userId, earning.currency);
      const allocations = await tx.royaltyAllocation.findMany({ where: { royaltyLineItemId: earning.royaltyLineItemId, userId, currency: earning.currency } });
      const booked = allocations.find(row => row.grossAmount.equals(earning.grossShareAmount) && row.heldAmount.gte(earning.netShareAmount));
      if (allocations.length && !booked) throw new Error('Held earning and royalty allocation need reconciliation before release.');
      if (booked) {
        const currentBalance = await tx.artistPayoutBalance.findUniqueOrThrow({ where: { userId } });
        if (currentBalance.pendingBalance.lt(earning.netShareAmount)) throw new Error('Held wallet balance needs reconciliation before release.');
        await tx.royaltyAllocation.update({ where: { id: booked.id }, data: { heldAmount: { decrement: earning.netShareAmount }, allocatedAmount: { increment: earning.netShareAmount } } });
      }
      const balance = await tx.artistPayoutBalance.upsert({ where: { userId }, create: { userId, currency: earning.currency, availableBalance: earning.netShareAmount, lifetimeEarnings: earning.netShareAmount }, update: { availableBalance: { increment: earning.netShareAmount }, ...(booked ? { pendingBalance: { decrement: earning.netShareAmount } } : { lifetimeEarnings: { increment: earning.netShareAmount } }), lastUpdatedAt: new Date() } });
      await tx.walletTransaction.create({ data: { userId, type: booked ? "earning_release" : "earning_credit", amount: booked ? 0 : earning.netShareAmount, currency: earning.currency, direction: booked ? "release" : "credit", idempotencyKey: `split-earning:${earning.id}:credit`, referenceType: "split_earning", referenceId: String(earning.id), balanceAfter: balance.availableBalance, availabilityStatus: "available", auditMetadata: { releasedAmount: earning.netShareAmount.toString(), reason: "payout_profile_verified" }, note: "Held split earnings released after manual payout-profile verification." } });
      await tx.splitEarningLineItem.update({ where: { id: earning.id }, data: { status: "credited" } });
    }
    return held.length;
  };
  return transaction ? execute(transaction) : prisma.$transaction(execute);
}

export async function reviewPayoutCredential(userId: number, input: { status: "under_review" | "changes_requested" | "verified" | "rejected" | "suspended"; note: string; actorId?: number | null }) {
  if (input.note.trim().length < 3) throw new Error("A verification note is required.");
  const existing = await prisma.payoutCredential.findUnique({ where: { userId } });
  if (!existing) throw new Error("Payout profile not found.");
  const allowed: Record<string, string[]> = { submitted: ["under_review", "changes_requested", "verified", "rejected"], under_review: ["changes_requested", "verified", "rejected"], changes_requested: ["under_review", "verified", "rejected"], verified: ["suspended"], rejected: ["under_review"], suspended: ["under_review", "verified"] };
  if (!allowed[existing.status]?.includes(input.status)) throw new Error(`Payout profile cannot move from ${existing.status} to ${input.status}.`);
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const current = await tx.payoutCredential.findUniqueOrThrow({ where: { userId } });
    if (!allowed[current.status]?.includes(input.status)) throw new Error("Payout profile changed during review. Refresh and try again.");
    const evidence = await tx.payoutVerification.findUnique({ where: { userId } });
    if (input.status === 'verified' && evidence) {
      if (evidence.status !== 'submitted' || !evidence.consentAt || !evidence.identityAssetId || !evidence.beneficiaryAssetId || evidence.credentialUpdatedAt?.getTime() !== current.updatedAt.getTime()) throw new Error('Complete current identity and beneficiary evidence before approving this verification.');
      if (await tx.storedAsset.count({ where: { id: { in: [evidence.identityAssetId, evidence.beneficiaryAssetId] }, ownerUserId: userId, assetType: 'private_kyc_document', deletedAt: null } }) !== 2) throw new Error('Verification evidence is missing or no longer available.');
    }
    const profile = await tx.payoutCredential.update({ where: { userId }, data: { status: input.status, verificationNote: input.note.trim(), rejectionReason: ["changes_requested", "rejected"].includes(input.status) ? input.note.trim() : null, verifiedAt: input.status === "verified" ? new Date() : null, verifiedByAdminId: input.status === "verified" ? input.actorId : null } });
    if (evidence) await tx.payoutVerification.update({ where: { userId }, data: { status: input.status === 'verified' ? 'verified' : ['changes_requested', 'rejected', 'suspended'].includes(input.status) ? 'changes_requested' : evidence.status, credentialUpdatedAt: profile.updatedAt } });
    await tx.notification.create({ data: { userId, title: input.status === 'verified' ? 'Payout verification approved' : 'Payout verification updated', body: input.status === 'verified' ? 'Your verified payout setup is ready across HYMN.' : input.note.trim(), href: '/payout', type: 'payout' } });
    const releasedEarnings = input.status === "verified" ? await releaseVerifiedPayoutEarnings(userId, tx) : 0;
    await tx.auditLog.create({ data: { actorId: input.actorId, action: "KYC_DECISION", entity: "payout_credential", entityId: String(profile.id), metadata: { previousStatus: existing.status, newStatus: input.status, note: input.note.trim(), releasedEarnings } } });
    return { profile, releasedEarnings };
  });
  return result;
}
// vercel trigger 9
