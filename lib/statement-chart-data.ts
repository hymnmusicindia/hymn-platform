import type { StatementDetail } from "./statement-analytics";

export type StatementChartMetric = "streams" | "revenue" | "earnings";
export interface StatementChartValue { label: string; value: number }
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

/** Aggregate only the selected currency's actual lines; missing months stay absent. */
export function statementChartData(lines: StatementDetail[], metric: StatementChartMetric, dimension: "month" | "platform" | "country"): StatementChartValue[] {
  const totals = new Map<string, number>();
  for (const line of lines) {
    const value = line[metric];
    if (value === null) continue;
    const rawLabel = line[dimension];
    const label = dimension === "country" && /^[A-Z]{2}$/.test(rawLabel) ? countryNames.of(rawLabel) ?? rawLabel : rawLabel;
    totals.set(label, Math.round(((totals.get(label) ?? 0) + value) * 1e6) / 1e6);
  }
  return [...totals].map(([label, value]) => ({ label, value })).sort(dimension === "month"
    ? (a, b) => a.label.localeCompare(b.label)
    : (a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/** Pie geometry represents positive net amounts; signed values remain in its legend. */
export function statementPieSlices(values: StatementChartValue[]) {
  const total = values.reduce((sum, row) => sum + Math.max(0, row.value), 0);
  let offset = 0;
  return values.map(row => {
    const percent = total > 0 ? Math.max(0, row.value) / total * 100 : 0;
    const slice = { ...row, percent, offset };
    offset += percent;
    return slice;
  });
}
