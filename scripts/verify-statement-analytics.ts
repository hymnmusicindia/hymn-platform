import assert from "node:assert/strict";
import { buildStatementReports, type StatementAnalyticsLine } from "../lib/statement-analytics";
import { statementChartData, statementPieSlices } from "../lib/statement-chart-data";

const line: StatementAnalyticsLine = {
  id: 1, releaseId: 25, isrc: "INHYM2600001", upc: "012345678905", platform: "Spotify", territory: "IN",
  statementMonth: new Date("2026-11-01Z"), salesMonth: new Date("2026-09-01Z"), salesType: "Stream",
  quantity: 14, streams: 14, downloads: null, netRevenue: "0.003948", release: { title: "Fixture" },
  statement: { currency: "USD", status: "imported", rolledBackAt: null, importedAt: new Date("2026-12-16Z") },
  allocations: [{ grossAmount: "0.003948", commissionAmount: "0.000197", allocatedAmount: "0.003751", heldAmount: 0 }]
};
const rows = buildStatementReports([line, { ...line, id: 2, statement: { ...line.statement!, currency: "INR" }, netRevenue: "20.123456", allocations: [] },
  { ...line, id: 3, statement: { ...line.statement!, rolledBackAt: new Date() } },
  { ...line, id: 4, statement: { ...line.statement!, status: "importing" } },
  { ...line, id: 5, statement: null }]);
assert.equal(rows.length, 2);
const usd = rows.find(row => row.currency === "USD")!;
assert.equal(usd.revenue, 0.003948); assert.equal(usd.earnings, 0.003751);
assert.equal(usd.details.length, 1); assert.equal(usd.streams, 14);
assert.deepEqual(usd.months, [{ month: "2026-11", streams: 14, revenue: 0.003948 }]);
assert.equal(usd.details[0].salesMonth, "2026-09");
assert.equal(rows.find(row => row.currency === "INR")!.earnings, 0, "No allocation means no fabricated personal earnings");
const adjustments = buildStatementReports([line, { ...line, id: 6, netRevenue: "-0.001", streams: null, downloads: 1, salesType: "Download", quantity: 1, allocations: [{grossAmount: "-0.001", commissionAmount: "-0.00005", allocatedAmount: 0, heldAmount: "-0.00095"}] }])[0];
assert.equal(adjustments.revenue, 0.002948); assert.equal(adjustments.streams, 14); assert.equal(adjustments.downloads,1);
assert.equal(adjustments.held,-0.00095); assert.equal(adjustments.details.find(row => row.id === 6)!.streams,null);
assert.deepEqual(buildStatementReports([]), []);
assert.deepEqual(statementChartData(usd.details,"revenue","month"),[{label:"2026-11",value:0.003948}]);
assert.deepEqual(statementChartData(adjustments.details,"streams","platform"),[{label:"Spotify",value:14}],"Downloads with unknown streams do not create stream counts");
assert.deepEqual(statementChartData(adjustments.details,"revenue","country"),[{label:"India",value:0.002948}]);
assert.deepEqual(statementChartData([],"earnings","month"),[]);
const slices=statementPieSlices([{label:"A",value:3},{label:"B",value:1},{label:"Correction",value:-2}]);
assert.deepEqual(slices.map(row=>row.percent),[75,25,0]);
assert.equal(slices[2].value,-2,"Signed adjustments remain available outside pie geometry");
assert.equal(statementPieSlices([{label:"Zero",value:0}])[0].percent,0);
console.log("PASS statement analytics: native currencies, six-decimal earnings, genuine reporting months, missing usage, signed adjustments and rollback filtering.");
