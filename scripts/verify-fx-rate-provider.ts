import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchUsdInrRate, parseRbiUsdInrRate } from "../lib/payout/exchange-rates";
import { PAYOUT_CONFIG } from "../lib/payout/config";

assert.equal(PAYOUT_CONFIG.exchangeRateRefreshHours, 72, "Conversion rates expire after three days by default.");
assert.equal(JSON.parse(readFileSync("vercel.json", "utf8")).crons.find((job: { path: string }) => job.path === "/api/cron/exchange-rate-refresh")?.schedule, "0 10 */3 * *", "The rate refresh cron runs every three days after the daily reference is published.");
assert.equal(parseRbiUsdInrRate("INR / 1 USD  | : 91.9857"), 91.9857);
assert.equal(parseRbiUsdInrRate("<td>INR / 1 USD</td><td>92.1234</td>"), 92.1234);
assert.equal(parseRbiUsdInrRate("INR / 1 USD | : 123.4500"), 123.45);
for (const body of ["", "USD / 1 INR: 91.2", "INR / 1 USD: 0", "INR / 1 USD: -91", "INR / 1 USD: 12000", "INR / 1 USD: unavailable"]) {
  assert.throws(() => parseRbiUsdInrRate(body), /valid USD\/INR/);
}

async function verifyProviderFallbacks() {
const originalFetch = globalThis.fetch;
const originalFallbackUrl = process.env.FX_RATE_PROVIDER_URL;
let calls: string[] = [];
try {
  process.env.FX_RATE_PROVIDER_URL = "https://fallback.fixture/rates";
  globalThis.fetch = async input => {
    calls.push(String(input));
    return new Response("<p>INR / 1 USD | : 92.2500</p>", { status: 200 });
  };
  assert.deepEqual(await fetchUsdInrRate(), { provider: "RBI site (FBIL reference rate)", rate: 92.25 });
  assert.equal(calls.length, 1, "RBI is primary and a successful RBI response avoids fallback traffic.");

  calls = [];
  globalThis.fetch = async input => {
    calls.push(String(input));
    return calls.length === 1 ? new Response("unavailable", { status: 503 }) : Response.json({ rates: { INR: 92.5 } });
  };
  assert.deepEqual(await fetchUsdInrRate(), { provider: "Frankfurter (fallback)", rate: 92.5 });
  assert.deepEqual(calls, ["https://www.rbi.org.in/home.aspx", "https://fallback.fixture/rates"]);

  globalThis.fetch = async input => String(input).includes("rbi.org.in")
    ? new Response("INR / 1 USD: 0", { status: 200 })
    : Response.json({ rates: { INR: "NaN" } });
  await assert.rejects(fetchUsdInrRate(), /RBI primary and fallback rate sources failed/);

  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  await assert.rejects(fetchUsdInrRate(), /RBI primary and fallback rate sources failed/);
} finally {
  globalThis.fetch = originalFetch;
  if (originalFallbackUrl === undefined) delete process.env.FX_RATE_PROVIDER_URL;
  else process.env.FX_RATE_PROVIDER_URL = originalFallbackUrl;
}

}
console.log("PASS USD/INR rate source: RBI primary, valid parsing, malformed/out-of-range rejection, fallback recovery, dual-source failure, and 72-hour freshness.");
void verifyProviderFallbacks().catch(error => { console.error(error); process.exitCode = 1; });
