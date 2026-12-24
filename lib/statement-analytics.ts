/** Read-only projection of imported statements; never credits balances. */
export interface StatementDetail {
  id: number; releaseId: number | null; title: string; releaseTitle: string; isrc: string | null; upc: string | null;
  month: string; salesMonth: string | null; platform: string; country: string;
  salesType: string; quantity: number; streams: number | null; downloads: number | null;
  revenue: number; grossShare: number; partnerShare: number; earnings: number; held: number;
}
export interface StatementReport {
  currency: string; importedAt: string | null; streams: number; downloads: number; revenue: number;
  grossShare: number; partnerShare: number; earnings: number; held: number;
  months: Array<{ month: string; streams: number; revenue: number }>;
  platforms: Array<{ platform: string; streams: number; revenue: number }>;
  details: StatementDetail[];
}
type Money = number | string | { toString(): string };
export interface StatementAnalyticsLine {
  id: number; releaseId: number | null; isrc: string | null; upc: string | null;
  platform: string; territory: string | null; statementMonth: Date; salesMonth: Date | null;
  salesType: string | null; quantity: number; streams: number | null; downloads: number | null; netRevenue: Money;
  release: { title: string } | null;
  track?: { title: string } | null;
  statement: { currency: string; status: string; rolledBackAt: Date | null; importedAt: Date | null } | null;
  allocations: Array<{ grossAmount: Money; commissionAmount: Money; allocatedAmount: Money; heldAmount: Money }>;
}
const amount = (value: Money) => Number(value.toString());
const add = (a: number, b: number) => Math.round((a + b) * 1e6) / 1e6;
export function buildStatementReports(lines: StatementAnalyticsLine[]): StatementReport[] {
  const reports = new Map<string, StatementReport>();
  for (const line of lines) {
    const statement = line.statement;
    if (!statement || statement.status !== "imported" || statement.rolledBackAt) continue;
    const currency = statement.currency.toUpperCase();
    let report = reports.get(currency);
    if (!report) {
      report = { currency, importedAt: null, streams: 0, downloads: 0, revenue: 0, grossShare: 0, partnerShare: 0, earnings: 0, held: 0, months: [], platforms: [], details: [] };
      reports.set(currency, report);
    }
    const detail: StatementDetail = {
      id: line.id, releaseId: line.releaseId, title: line.track?.title ?? line.release?.title ?? "Catalogue recording", releaseTitle: line.release?.title ?? "Catalogue recording", isrc: line.isrc, upc: line.upc,
      month: line.statementMonth.toISOString().slice(0, 7), salesMonth: line.salesMonth?.toISOString().slice(0, 7) ?? null,
      platform: line.platform, country: line.territory ?? "Not reported", salesType: line.salesType ?? "Not reported",
      quantity: line.quantity, streams: line.streams, downloads: line.downloads, revenue: amount(line.netRevenue),
      grossShare: 0, partnerShare: 0, earnings: 0, held: 0
    };
    for (const allocation of line.allocations) {
      detail.grossShare = add(detail.grossShare, amount(allocation.grossAmount));
      detail.partnerShare = add(detail.partnerShare, amount(allocation.commissionAmount));
      detail.earnings = add(detail.earnings, amount(allocation.allocatedAmount));
      detail.held = add(detail.held, amount(allocation.heldAmount));
    }
    report.details.push(detail);
    report.streams += detail.streams ?? 0; report.downloads += detail.downloads ?? 0;
    for (const key of ["revenue", "grossShare", "partnerShare", "earnings", "held"] as const) report[key] = add(report[key], detail[key]);
    const importedAt = statement.importedAt?.toISOString() ?? null;
    if (importedAt && (!report.importedAt || importedAt > report.importedAt)) report.importedAt = importedAt;
    let month = report.months.find(row => row.month === detail.month);
    if (!month) { month = { month: detail.month, streams: 0, revenue: 0 }; report.months.push(month); }
    month.streams += detail.streams ?? 0; month.revenue = add(month.revenue, detail.revenue);
    let platform = report.platforms.find(row => row.platform === detail.platform);
    if (!platform) { platform = { platform: detail.platform, streams: 0, revenue: 0 }; report.platforms.push(platform); }
    platform.streams += detail.streams ?? 0; platform.revenue = add(platform.revenue, detail.revenue);
  }
  return [...reports.values()].sort((a,b) => a.currency.localeCompare(b.currency)).map(report => ({ ...report,
    months: report.months.sort((a,b) => a.month.localeCompare(b.month)),
    details: report.details.sort((a,b) => b.month.localeCompare(a.month) || b.id-a.id),
    platforms: report.platforms.sort((a,b) => b.streams-a.streams)
  }));
}
