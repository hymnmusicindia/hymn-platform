"use client";

import { useId, useState } from "react";
import type { StatementDetail } from "@/lib/statement-analytics";
import { statementChartData, statementPieSlices, type StatementChartMetric, type StatementChartValue } from "@/lib/statement-chart-data";
import styles from "./statement-charts.module.css";

const colors = ["#a69bff", "#6acbb5", "#edb576", "#7eb9ee", "#da92c6", "#c5cf7b", "#e59292", "#85a4ad"];
const metrics: Array<{ key: StatementChartMetric; label: string }> = [
  { key: "streams", label: "Streams" }, { key: "revenue", label: "Reported revenue" }, { key: "earnings", label: "Your earnings" }
];

function Distribution({ title, values, format }: { title: string; values: StatementChartValue[]; format: (value: number) => string }) {
  const [active, setActive] = useState<string | null>(null);
  const id = useId();
  // Keep the donut readable without dropping the remaining categories.
  const positive = values.filter(row => row.value >= 0);
  const displayed = [...(positive.length > 8 ? [...positive.slice(0, 7), { label: "Other categories", value: Math.round(positive.slice(7).reduce((n, row) => n + row.value, 0) * 1e6) / 1e6 }] : positive), ...values.filter(row => row.value < 0)];
  const slices = statementPieSlices(displayed);
  const positiveTotal = slices.reduce((n, row) => n + Math.max(0, row.value), 0);
  const selected = slices.find(row => row.label === active);
  const signedTotal = values.reduce((n, row) => n + row.value, 0);
  const hasNegative = values.some(row => row.value < 0);
  return <section className={styles.card} aria-labelledby={id}>
    <div className={styles.cardHeading}><span className={styles.eyebrow}>Share of performance</span><h3 id={id}>{title}</h3></div>
    <div className={styles.distribution}>
      <div className={styles.donutWrap}>
        <svg viewBox="0 0 200 200" className={styles.donut} role="img" aria-label={`${title} pie chart`}>
          <title>{title}: {values.map(row => `${row.label} ${format(row.value)}`).join(", ")}</title>
          <circle cx="100" cy="100" r="74" fill="none" stroke="var(--border)" strokeWidth="23" />
          {slices.filter(row => row.percent > 0).map(row => {
            const index = slices.indexOf(row);
            return <circle key={row.label} cx="100" cy="100" r="74" pathLength="100" fill="none" stroke={colors[index % colors.length]} strokeWidth={active === row.label ? 29 : 23} strokeDasharray={`${row.percent} ${100-row.percent}`} strokeDashoffset={-row.offset} transform="rotate(-90 100 100)" className={styles.slice} opacity={active && active !== row.label ? 0.35 : 1} onMouseEnter={() => setActive(row.label)} onMouseLeave={() => setActive(null)}><title>{row.label}: {format(row.value)} ({row.percent.toFixed(1)}%)</title></circle>;
          })}
        </svg>
        <div className={styles.donutCenter} aria-live="polite"><strong>{selected ? `${selected.percent.toFixed(1)}%` : format(signedTotal)}</strong><span>{selected?.label ?? "Net total"}</span></div>
      </div>
      <ul className={styles.legend} aria-label={`${title} values`}>
        {slices.map((row,index) => <li key={row.label}><button type="button" aria-pressed={active === row.label} onClick={() => setActive(active === row.label ? null : row.label)} onMouseEnter={() => setActive(row.label)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(row.label)} onBlur={() => setActive(null)}><span className={styles.dot} style={{background:colors[index % colors.length]}} /><span className={styles.legendLabel}>{row.label}<small>{row.value < 0 ? "Negative adjustment" : `${row.percent.toFixed(1)}%`}</small></span><strong>{format(row.value)}</strong></button></li>)}
      </ul>
    </div>
    {!positiveTotal && <p className={styles.note}>No positive reported values to draw a pie chart for this selection.</p>}
    {hasNegative && <p className={styles.note}>Pie slices show positive net values only. Negative adjustments remain in the net total and statement details.</p>}
  </section>;
}

export function StatementCharts({ details, currency }: { details: StatementDetail[]; currency: string }) {
  const [metric, setMetric] = useState<StatementChartMetric>("streams");
  const [activeMonth, setActiveMonth] = useState<string | null>(null);
  const id = useId();
  const format = (value: number) => new Intl.NumberFormat("en-IN", metric === "streams" ? {maximumFractionDigits:0} : {style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:6}).format(value);
  const monthly = statementChartData(details, metric, "month");
  const maximum = Math.max(...monthly.map(row => row.value), 0);
  const minimum = Math.min(...monthly.map(row => row.value), 0);
  const range = maximum - minimum || 1;
  const baseline = -minimum / range * 100;
  const hasNegative = monthly.some(row => row.value < 0);
  const label = metrics.find(row => row.key === metric)!.label;
  const selected = monthly.find(row => row.label === activeMonth);
  return <section className={styles.charts} aria-labelledby={id}>
    <div className={styles.heading}><div><span className={styles.eyebrow}>The bigger picture</span><h2 id={id}>Your report, at a glance.</h2><p>Charts follow the release and search filters. Amounts stay in {currency}.</p></div><div className={styles.toggle} role="group" aria-label="Chart metric">{metrics.map(row => <button key={row.key} type="button" aria-pressed={metric === row.key} onClick={() => {setMetric(row.key);setActiveMonth(null);}}>{row.label}</button>)}</div></div>
    <section className={styles.card} aria-label="Monthly performance chart">
      <div className={styles.barHeading}><div><span className={styles.eyebrow}>Reporting month</span><h3>{label} over time</h3></div><div className={styles.readout} aria-live="polite"><strong>{selected ? format(selected.value) : `${monthly.length} reported month${monthly.length === 1 ? "" : "s"}`}</strong><span>{selected?.label ?? "Hover, tap or focus a bar"}</span></div></div>
      {monthly.length ? <div className={styles.plotScroll}><div className={styles.plot} style={{minWidth:Math.max(240,monthly.length*74)}}>
        {[0,1,2,3,4].map(tick => {
          const value = maximum-(maximum-minimum)*tick/4;
          if (hasNegative && Math.abs(value) < range * 0.1) return null;
          return <div key={tick} className={styles.gridline} style={{top:`${tick*25}%`}}><span>{format(value)}</span></div>;
        })}
        {hasNegative && <div className={styles.gridline} style={{bottom:`${baseline}%`,borderTopStyle:"solid"}}><span>{format(0)}</span></div>}
        <div className={styles.bars}>{monthly.map(row => <button key={row.label} type="button" className={styles.barColumn} aria-label={`${row.label}: ${format(row.value)} ${label}`} aria-pressed={activeMonth === row.label} onMouseEnter={() => setActiveMonth(row.label)} onMouseLeave={() => setActiveMonth(null)} onFocus={() => setActiveMonth(row.label)} onBlur={() => setActiveMonth(null)} onClick={() => setActiveMonth(activeMonth === row.label ? null : row.label)}><span className={styles.barSpace}><span className={styles.bar} data-negative={row.value < 0} style={{position:"absolute",bottom:`${baseline-(row.value < 0 ? Math.abs(row.value)/range*100 : 0)}%`,height:`${Math.abs(row.value)/range*100}%`}} /></span><span className={styles.month}>{row.label}</span></button>)}</div>
      </div></div> : <p className={styles.empty}>No reported {metric === "streams" ? "stream counts" : "values"} match this selection.</p>}
      <p className={styles.note}>{hasNegative ? "Coral bars below zero mark negative adjustments. " : ""}Only reported months appear. Missing months are not filled with estimates.{metric === "streams" && details.some(row => row.streams === null) ? " Lines without a reported stream count are excluded." : ""}{metric === "earnings" ? " Your earnings show allocated credits; held earnings remain in the statement details." : ""}</p>
    </section>
    <div className={styles.pies}><Distribution key={`platform-${metric}-${currency}`} title="By platform" values={statementChartData(details,metric,"platform")} format={format}/><Distribution key={`country-${metric}-${currency}`} title="By country" values={statementChartData(details,metric,"country")} format={format}/></div>
  </section>;
}
