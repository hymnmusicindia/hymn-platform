import { getLatestUsdInrRate } from './payout/exchange-rates';
import { playlistCuratorAmounts } from './playlist-review-finance';
import { prisma } from "@/lib/prisma";
import { INCOME_MINIMUM_INR, WALLET_SOURCES, walletIncomeBalances } from "@/lib/income-policy";
import { partnershipMinimumPayout } from "@/lib/partnerships";
import { PAYOUT_CONFIG } from "@/lib/payout/config";
import { clearedReferralMinor } from "@/lib/referral-commissions";
import type { IncomeSource, IncomeSummary } from './income-explorer';
export async function getIncomeSummary(userId:number): Promise<IncomeSummary> {
  const [balance,ledger,requests,commissions,referralPayouts,cleared,reviews,credit,routes]=await Promise.all([
    prisma.artistPayoutBalance.findUnique({where:{userId}}),
    prisma.walletTransaction.findMany({where:{userId},select:{type:true,amount:true,direction:true,currency:true}}),
    prisma.payoutRequest.findMany({where:{userId},select:{sourceType:true,amount:true,status:true}}),
    prisma.referralCommission.groupBy({by:["status"],where:{referral:{userId}},_sum:{netMinor:true}}),
    prisma.referralCommissionPayout.findMany({where:{userId},select:{amountMinor:true,status:true}}),
    prisma.$transaction(tx=>clearedReferralMinor(tx,userId)),
    prisma.playlistReviewRequest.findMany({where:{listing:{ownerId:userId,isHymn:false},payoutStatus:{in:["HELD","PAID","FROZEN"]}},select:{id:true,amountMinor:true,payoutStatus:true,reviewedAt:true,status:true}}),
    prisma.user.findUnique({where:{id:userId},select:{referralCredits:true}}),
    prisma.routeTransfer.findMany({where:{userId,status:{not:"cancelled"}},select:{sourceKey:true,amountMinor:true,status:true}})
  ]);
  const routeAllocations=routes.map(row=>({sourceType:row.sourceKey.startsWith("studio:")?"studio":row.sourceKey.startsWith("beat:")?"producer_beat_sales":"mixed",amount:row.amountMinor/100,status:row.status==="settled"?"PAID":"REQUESTED"}));
  const allRequests=[...requests.map(row=>({...row,amount:Number(row.amount)})),...routeAllocations];
  const walletCurrency = balance?.currency || "INR";
  const localBalance = walletCurrency === "INR";
  const rate = await getLatestUsdInrRate();
  const wallet=walletIncomeBalances(localBalance ? Number(balance?.lifetimeEarnings??0) : 0,localBalance ? Number(balance?.availableBalance??0) : 0,ledger.filter(row=>row.currency === "INR").map(row=>({...row,amount:Number(row.amount)})),allRequests);
  const labels={artist_royalty:"Distribution royalties",studio:"Mixing & mastering gigs",producer_beat_sales:"Beat sales",other:"Other wallet income"};
  const walletRequestPending = requests.some(row => ['REQUESTED','UNDER_REVIEW','APPROVED','PROCESSING'].includes(row.status));
  const sources: IncomeSource[]=WALLET_SOURCES.map(key=>({key,label:labels[key],earned:wallet.totals[key],available:wallet.spendable[key],held:allRequests.filter(row=>row.sourceType===key&&["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"].includes(row.status)).reduce((sum,row)=>sum+Number(row.amount),0),paid:allRequests.filter(row=>row.sourceType===key&&row.status==="PAID").reduce((sum,row)=>sum+Number(row.amount),0),minimum:key==="artist_royalty"?(localBalance ? PAYOUT_CONFIG.minimumPayoutUsd * (rate?.rate || 0) : walletCurrency === "USD" ? PAYOUT_CONFIG.minimumPayoutUsd : 0):INCOME_MINIMUM_INR[key],currency:key==="artist_royalty"?walletCurrency:"INR",route:"wallet",requestPending:walletRequestPending}));
  if (!localBalance && balance) {
    const royalty = sources.find(row=>row.key==='artist_royalty')!;
    Object.assign(royalty,{earned:Number(balance.lifetimeEarnings),available:Math.max(0,Number(balance.availableBalance)),held:Math.max(0,Number(balance.pendingBalance)),paid:Number(balance.lifetimePaid)});
  }
  const referralPaid=referralPayouts.filter(row=>row.status==="PAID").reduce((sum,row)=>sum+row.amountMinor/100,0);
  const referralHeld=referralPayouts.filter(row=>row.status==="REQUESTED").reduce((sum,row)=>sum+row.amountMinor/100,0);
  const earned=commissions.filter(row=>row.status!=="EXCLUDED").reduce((sum,row)=>sum+(row._sum.netMinor??0)/100,0);
  const curatorAmounts = await playlistCuratorAmounts(prisma, reviews);
  const curatorAvailable=reviews.filter(row=>row.payoutStatus==="HELD"&&["NOT_A_FIT","SHORTLISTED"].includes(row.status)&&row.reviewedAt&&row.reviewedAt.getTime()<Date.now()-7*86400000).reduce((sum,row)=>sum+(curatorAmounts.get(row.id) || 0)/100,0);
  sources.push({key:"referral",label:"Referral commissions",earned,available:Math.max(0,cleared/100-referralPaid-referralHeld),held:Math.max(0,earned-cleared/100)+referralHeld,paid:referralPaid,minimum:await partnershipMinimumPayout(prisma,userId)/100,currency:"INR",route:"referral",requestPending:referralHeld>0});
  sources.push({key:"curator",label:"Playlist curator reviews",earned:reviews.reduce((sum,row)=>sum+(curatorAmounts.get(row.id) || 0)/100,0),available:curatorAvailable,held:reviews.filter(row=>row.payoutStatus!=="PAID").reduce((sum,row)=>sum+(curatorAmounts.get(row.id) || 0)/100,0)-curatorAvailable,paid:reviews.filter(row=>row.payoutStatus==="PAID").reduce((sum,row)=>sum+(curatorAmounts.get(row.id) || 0)/100,0),minimum:INCOME_MINIMUM_INR.curator,currency:"INR",route:"curator"});
  return {sources,checkoutCredit:Number(credit?.referralCredits??0),reconciliationRequired:wallet.unresolved || (!localBalance && ledger.some(row=>row.currency === "INR" && Number(row.amount) !== 0))};
}
