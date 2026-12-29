import { parseEnv } from 'node:util';
import { loadEnvConfig } from '@next/env';
import { PrismaClient } from '@prisma/client';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
if (!process.env.DATABASE_URL && existsSync('.env.hostinger')) process.env.DATABASE_URL = parseEnv(readFileSync('.env.hostinger','utf8')).DATABASE_URL;
const db=new PrismaClient({log:[]});
async function main(){
 const result=await db.$transaction(async tx=>{
  await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
  await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '15000ms'");
  const scalar=async(sql:string)=>Number((await tx.$queryRawUnsafe<{count:bigint}[]>(sql))[0]?.count||0);
  const counts={
   wallets:await scalar('SELECT COUNT(*) FROM artist_payout_balances'),
   walletCurrencyConflicts:await scalar("SELECT COUNT(DISTINCT b.user_id) FROM artist_payout_balances b JOIN wallet_transactions w ON w.user_id=b.user_id WHERE w.currency<>b.currency AND w.amount<>0"),
   walletLedgerMismatches:await scalar("SELECT COUNT(*) FROM artist_payout_balances b WHERE ABS(b.available_balance+b.pending_balance-COALESCE((SELECT SUM(CASE WHEN w.direction='debit' THEN -ABS(w.amount) WHEN w.direction='credit' THEN ABS(w.amount) ELSE 0 END) FROM wallet_transactions w WHERE w.user_id=b.user_id AND w.currency=b.currency),0))>0.000001"),
   duplicateHeldReleaseCredits:await scalar("SELECT COUNT(*) FROM wallet_transactions w JOIN split_earning_line_items e ON w.reference_type='split_earning' AND w.reference_id=e.id::text WHERE w.type='earning_credit' AND EXISTS(SELECT 1 FROM royalty_allocations a JOIN wallet_transactions original ON original.reference_type='royalty_allocation' AND original.reference_id=a.id::text WHERE a.royalty_line_item_id=e.royalty_line_item_id AND a.user_id=e.recipient_user_id AND original.direction='credit')"),
   importCountMismatches:await scalar("SELECT COUNT(*) FROM royalty_import_jobs WHERE state='completed' AND row_count<>matched_count+unmatched_count+error_count+ignored_count"),
   royaltyAllocationMismatches:await scalar("SELECT COUNT(*) FROM royalty_line_items l JOIN royalty_statements s ON s.id=l.statement_id WHERE s.status='imported' AND s.rolled_back_at IS NULL AND ABS(l.net_revenue-COALESCE((SELECT SUM(a.allocated_amount+a.held_amount+a.commission_amount) FROM royalty_allocations a WHERE a.royalty_line_item_id=l.id),0))>0.000001"),
   payoutProfilesNotVerified:await scalar("SELECT COUNT(*) FROM payout_requests p LEFT JOIN payout_credentials c ON c.user_id=p.user_id WHERE p.status IN ('APPROVED','PROCESSING') AND (c.id IS NULL OR c.status<>'verified')"),
   negativeWallets:await scalar('SELECT COUNT(*) FROM artist_payout_balances WHERE available_balance<0 OR pending_balance<0'),
   unmatchedRoyaltyRows:await scalar("SELECT COUNT(*) FROM unmatched_royalty_rows WHERE status='unmatched'"),
   referralEvidenceNeedsReview:await scalar("SELECT COUNT(*) FROM acquisition_revenue_evidence WHERE status IN ('RECONCILIATION_REQUIRED','ADJUSTMENT_REQUIRED')"),
   splitPrecisionColumns:await tx.$queryRawUnsafe("SELECT column_name,numeric_scale FROM information_schema.columns WHERE table_schema='public' AND table_name='split_earning_line_items' AND column_name IN ('gross_share_amount','net_share_amount')"),
  };
  return {checkedAt:new Date().toISOString(),mode:'READ ONLY',counts};
 },{isolationLevel:'RepeatableRead',timeout:60000});
 mkdirSync('.cache',{recursive:true});writeFileSync('.cache/money-audit-readonly.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}
main().catch(error=>{console.error(JSON.stringify({error:'Read-only database audit could not complete. No writes were requested.',name:error?.name||'Error',code:error?.code||error?.errorCode||'CONNECTION_OR_SCHEMA_ERROR',diagnosticCodes:String(error?.message||'').match(/P[0-9]{4}|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EPERM/g)||[]}));process.exitCode=1}).finally(()=>db.$disconnect());
