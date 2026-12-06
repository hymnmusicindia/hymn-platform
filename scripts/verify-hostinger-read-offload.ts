import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import vm from "node:vm";
import ts from "typescript";
import { publicCountCache } from "../lib/public-count-cache";
import { positiveCapabilityCache } from "../lib/positive-capability-cache";

async function main() {
  if (process.argv[2] === "--restart") {
    const cache = publicCountCache(() => process.argv[3], () => "fixture", () => 1000);
    assert.equal(await cache(async () => { throw new Error("Restart should read disk without querying Neon"); }), 42);
    return;
  }
  await fs.mkdir(".cache", { recursive: true });
  const root = await fs.mkdtemp(path.resolve(".cache/read-offload-"));
  try {
    let time = 1000, calls = 0;
    const load = async () => { calls++; return 42; };
    const freshCache = () => publicCountCache(() => root, () => "fixture", () => time);
    let cache = freshCache();
    assert.deepEqual(await Promise.all(Array.from({ length: 50 }, () => cache(load))), Array(50).fill(42));
    assert.equal(calls, 1, "Concurrent misses share one database read in a worker");
    await cache(load); assert.equal(calls, 1);
    const restart = spawnSync(process.execPath, ["--import", "tsx", "scripts/verify-hostinger-read-offload.ts", "--restart", root], { encoding: "utf8", windowsHide: true });
    assert.equal(restart.status, 0, restart.stderr);
    const target = path.join(root, (await fs.readdir(root))[0]);
    time += 299_999; await cache(load); assert.equal(calls, 1);
    cache = freshCache(); await cache(load); assert.equal(calls, 1, "Disk hits retain the original timestamp");
    time++; await cache(load); assert.equal(calls, 2, "Expire at exactly five minutes");
    for (const invalid of ["broken JSON", JSON.stringify({ at: time + 1, count: 3 }), JSON.stringify({ at: time, count: -1 }), JSON.stringify({ at: time, count: 1.5 }), JSON.stringify({ at: time, count: "4" }), JSON.stringify({ at: "bad", count: 3 }), "x".repeat(257), "null"]) {
      await fs.writeFile(target, invalid);
      cache = freshCache();
      const before: number = calls; assert.equal(await cache(load), 42); assert.equal(calls, before + 1);
    }
    await fs.writeFile(target, JSON.stringify({ at: time, count: 0 }));
    cache = freshCache();
    assert.equal(await cache(load), 0, "Zero is a valid cached count");
    const other = publicCountCache(() => root, () => "different database", () => time);
    assert.equal(await other(async () => 7), 7, "Different databases do not share a count");
    assert.equal((await fs.readdir(root)).length, 2);
    await fs.writeFile(target, "invalid");
    cache = freshCache();
    await assert.rejects(cache(async () => { throw new Error("database unavailable"); }), /database unavailable/);
    assert.equal(await cache(load), 42, "A rejected load releases the in-flight entry");
    for (const count of [-1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      await fs.writeFile(target, "invalid");
      cache = freshCache();
      await assert.rejects(cache(async () => count), /Invalid public track count/);
      assert.equal(await fs.readFile(target, "utf8"), "invalid", "Bad database output is never cached");
    }
    const blocked = path.join(root, "not-a-directory"); await fs.writeFile(blocked, "file");
    const unavailable = publicCountCache(() => blocked, () => "fixture", () => time);
    assert.equal(await unavailable(load), 42, "Filesystem failure preserves successful database reads");
    assert.equal(await unavailable(async () => { throw new Error("Memory must cover unavailable disk"); }), 42);
    time += 300_000;
    await assert.rejects(unavailable(async () => { throw new Error("db failure"); }), /db failure/);
    let disabledCalls = 0;
    const disabled = publicCountCache(() => null, () => "fixture");
    await disabled(async () => ++disabledCalls); await disabled(async () => ++disabledCalls);
    assert.equal(disabledCalls, 2);
    assert.ok(!(await fs.readdir(root)).some(name => name.endsWith(".tmp")), "Atomic write temporary files are cleaned up");

    let probes = 0, exists = false, fail = false;
    time = 1000;
    const capability = positiveCapabilityCache(async () => { probes++; if (fail) throw new Error("probe failed"); return exists; }, 300_000, () => time);
    assert.equal(await capability(), false); assert.equal(await capability(), false); assert.equal(probes, 2);
    fail = true; await assert.rejects(capability(), /probe failed/);
    fail = false; exists = true;
    assert.deepEqual(await Promise.all(Array.from({ length: 50 }, capability)), Array(50).fill(true));
    assert.equal(probes, 4, "Schema discovery retries failures/missing tables and coalesces concurrent probes");
    time += 299_999; assert.equal(await capability(), true); assert.equal(probes, 4);
    time++; await capability(); assert.equal(probes, 5);
    await verifyHomeContract(path.join(root, "home-contract"));
    console.log("PASS Hostinger read offload: concurrent misses, process restart, TTL boundary, corrupt/oversized/future cache, zero count, database isolation, database failures, invalid results, filesystem failure, disable path, atomic cleanup and schema probe retry/coalescing/expiry.");
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}

async function verifyHomeContract(root: string) {
  let time = 1000, count = 11n, reads = 0, fail = false, enabled = true;
  const countCache = publicCountCache(() => root, () => "contract-fixture", () => time);
  const nextEntries = new Map<string, { at: number; value: unknown }>();
  const mocks: Record<string, unknown> = {
    "next/cache": { unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
      const key = keys.join(":"); const entry = nextEntries.get(key);
      if (entry && time - entry.at < 300_000) return entry.value;
      const value = await fn(); nextEntries.set(key, { at: time, value }); return value;
    } },
    "./public-count-cache": { cachedPublicTrackCount: countCache, publicCountCacheEnabled: () => enabled },
    "@prisma/client": { Prisma: { sql: (strings: TemplateStringsArray) => strings.join(""), join: (ids: number[]) => ids, empty: "" } },
    "./home-release-variety": {},
    "./release-media": { canonicalReleaseArtworkUrl: (id: number) => `/api/releases/${id}/artwork` },
    "@/lib/db": {
      listAllBeats: async () => [{ id: 2, title: "Beat", producerName: "Artist", genre: "Pop", bpm: 90, price: 120, artworkUrl: "/beat.jpg" }],
      listProducerProfiles: async () => [], listRecentGoogleAvatarUrls: async () => [],
      getSiteSettings: async () => ({ homeFeaturedReleaseIds: [] })
    },
    "@/lib/prisma": { prisma: { purchaseReview: { findMany: async () => [] }, $queryRaw: async (sql: string) => {
      if (sql.includes("COALESCE")) { reads++; if (fail) throw new Error("database unavailable"); return [{ total: count }]; }
      return [{ id: 1, title: "Release", artistName: "Actual artist", artworkUrl: "/cover.jpg", releaseType: "single", releaseTitle: null }];
    } } }
  };
  async function moduleExports(file: string, dependencies: Record<string, unknown>) {
    const sandbox = { exports: {} as Record<string, () => Promise<Record<string, unknown>>>, process: { env: { DATABASE_URL: "postgresql://fixture.invalid/test" } }, require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected contract dependency ${name}`); return dependencies[name];
    } };
    vm.runInNewContext(ts.transpileModule(await fs.readFile(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
    return sandbox.exports;
  }
  const home = await moduleExports("lib/public-home-data.ts", mocks);
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 11);
  count = 12n; time += 299_999;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 11); assert.equal(reads, 1);
  time++;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 12); assert.equal(reads, 2, "Composed homepage caches do not double the count TTL");
  fail = true; time += 300_000;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, null, "An expired count is not served after a database failure");
  fail = false; count = 13n;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 13, "Failure does not prevent recovery");
  enabled = false;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 13, "Non-Hostinger environments retain Next caching");
  count = 14n;
  assert.equal((await home.getPublicHomePreview()).liveTrackCount, 13);
  const route = await moduleExports("app/api/customer-app/home/route.ts", {
    "next/server": { NextResponse: Response }, "@/lib/public-home-data": home,
    "@/lib/artwork-preview": { artworkPreviewUrl: (url: string) => url }
  });
  const response = await route.GET() as unknown as Response;
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=60, stale-while-revalidate=300");
  assert.deepEqual(await response.json(), {
    releases: [{ id: 1, title: "Release", artistName: "Actual artist", artworkUrl: "/api/releases/1/artwork" }],
    beats: [{ id: 2, title: "Beat", producerName: "Artist", genre: "Pop", bpm: 90, price: 120, artworkUrl: "/beat.jpg" }]
  });
  console.log("PASS actual homepage data and customer-app route: count expiry, cache composition, database outage/recovery, non-Hostinger fallback, response shape, artwork links, artist credits and HTTP cache headers.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
