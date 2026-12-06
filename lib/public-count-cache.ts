import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { CANONICAL_HOSTINGER_STORAGE_ROOT } from "./hostinger-storage";

const TTL = 300_000;
const validCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

/** Public display counts only. Never use for eligibility, billing or authorization. */
export function publicCountCache(directory: () => string | null, identity: () => string, now = Date.now) {
  const pending = new Map<string, Promise<number>>();
  let memory: { target: string; at: number; count: number } | undefined;
  return async (load: () => Promise<number>) => {
    const root = directory();
    if (!root) return load();
    const key = createHash("sha256").update(identity()).digest("hex");
    const target = path.join(root, `${key}.json`);
    if (memory?.target === target && now() >= memory.at && now() - memory.at < TTL) return memory.count;
    const running = pending.get(target);
    if (running) return running;
    const work = (async () => {
      try {
        if ((await fs.stat(target)).size <= 256) {
          const entry = JSON.parse(await fs.readFile(target, "utf8"));
          const age = now() - entry.at;
          if (Number.isSafeInteger(entry.at) && age >= 0 && age < TTL && validCount(entry.count)) {
            memory = { target, at: entry.at, count: entry.count };
            return entry.count as number;
          }
        }
      } catch { /* Missing/corrupt/unavailable cache falls through to PostgreSQL. */ }
      const count = await load();
      if (!validCount(count)) throw new Error("Invalid public track count.");
      const entry = { at: now(), count };
      const temporary = `${target}.${randomUUID()}.tmp`;
      try {
        await fs.mkdir(root, { recursive: true });
        await fs.writeFile(temporary, JSON.stringify(entry), { flag: "wx", mode: 0o600 });
        await fs.rename(temporary, target);
      } catch { /* Cache storage must never prevent a successful database read. */ }
      finally { await fs.unlink(temporary).catch(() => undefined); }
      memory = { target, ...entry };
      return count;
    })();
    pending.set(target, work);
    try { return await work; } finally { if (pending.get(target) === work) pending.delete(target); }
  };
}

export function publicCountCacheEnabled() {
  return process.env.NODE_ENV === "production" && process.platform === "linux" && process.env.VERCEL !== "1"
    && process.env.HYMN_PUBLIC_COUNT_CACHE_DISABLED !== "true" && existsSync(CANONICAL_HOSTINGER_STORAGE_ROOT);
}

export const cachedPublicTrackCount = publicCountCache(
  () => publicCountCacheEnabled() ? path.join(CANONICAL_HOSTINGER_STORAGE_ROOT, ".public-count-cache") : null,
  () => `live-tracks-v1:${process.env.DATABASE_URL ?? ""}`
);
