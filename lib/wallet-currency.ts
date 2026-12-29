import type { Prisma } from '@prisma/client';
/** The current wallet has one currency. Never silently add or reverse another currency. */
export async function assertWalletCurrency(tx: Prisma.TransactionClient, userId: number, currency = 'INR') {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error('A valid wallet currency is required.');
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(81422070, ${userId}::integer)::text`;
  const balance = await tx.artistPayoutBalance.findUnique({ where: { userId }, select: { currency: true, availableBalance: true } });
  if (balance && balance.currency !== currency) throw new Error(`Wallet currency ${balance.currency} cannot receive ${currency}. Finance must reconcile the currency before posting this entry.`);
  return balance;
}
