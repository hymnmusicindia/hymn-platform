import 'server-only';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { managedStorageRoot } from './hostinger-storage';

// Separate from Prisma DATABASE_URL: business and financial records stay in PostgreSQL.
// This private file survives Hostinger deployments; environment values take precedence.
let loaded = false;
export function operationsConfigured() {
  if (!loaded) {
    const file = path.join(managedStorageRoot(), 'operations.env');
    if (existsSync(file)) process.loadEnvFile(file);
    loaded = true;
  }
  return Boolean(process.env.HOSTINGER_OPERATIONS_DATABASE && process.env.HOSTINGER_OPERATIONS_USER && process.env.HOSTINGER_OPERATIONS_PASSWORD);
}
const state = globalThis as typeof globalThis & { hymnOperationsPool?: Pool; hymnOperationsReady?: Promise<void> };
export async function operationsPool(): Promise<Pool> {
  if (!operationsConfigured()) throw new Error('Hostinger operations database is not configured.');
  if (!state.hymnOperationsPool) state.hymnOperationsPool = mysql.createPool({
    host: process.env.HOSTINGER_OPERATIONS_HOST || '127.0.0.1', port: Number(process.env.HOSTINGER_OPERATIONS_PORT || 3306),
    user: process.env.HOSTINGER_OPERATIONS_USER, password: process.env.HOSTINGER_OPERATIONS_PASSWORD,
    database: process.env.HOSTINGER_OPERATIONS_DATABASE, connectionLimit: 3, maxIdle: 1, idleTimeout: 30000,
    timezone: 'Z', charset: 'utf8mb4', connectTimeout: 5000, queueLimit: 50,
  });
  const pool = state.hymnOperationsPool;
  state.hymnOperationsReady ??= (async () => {
    for (const sql of schema) await pool.query(sql);
  })().catch(error => { state.hymnOperationsReady = undefined; throw error; });
  await state.hymnOperationsReady;
  return pool;
}
export async function operationsRows<T extends object>(sql: string, params: Array<string|number|boolean|Date|null> = []): Promise<T[]> {
  const [rows] = await (await operationsPool()).execute<(T & RowDataPacket)[]>(sql, params);
  return rows;
}
const schema = [
  `CREATE TABLE IF NOT EXISTS hymn_replay_profiles (
    profile_key VARCHAR(255) COLLATE utf8mb4_bin PRIMARY KEY, value_json JSON NOT NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_playlist_observations (
    observation_key VARCHAR(191) COLLATE utf8mb4_bin PRIMARY KEY, listing_id INT NULL,
    action VARCHAR(40) NOT NULL, value_json JSON NOT NULL, created_at DATETIME(3) NOT NULL,
    INDEX playlist_history(listing_id,action,created_at), INDEX playlist_collection(action,created_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_cron_leases (
    lease_key VARCHAR(191) PRIMARY KEY, run_id VARCHAR(64) NOT NULL, leased_until BIGINT NOT NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_cron_records (
    record_key VARCHAR(191) PRIMARY KEY, entity_id VARCHAR(64) NOT NULL, action VARCHAR(32) NOT NULL,
    metadata JSON NOT NULL, created_at DATETIME(3) NOT NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_conversion_events (
    event_key VARCHAR(191) PRIMARY KEY, event VARCHAR(64) NOT NULL, source VARCHAR(12) NOT NULL,
    user_id INT NULL, session_id VARCHAR(36) NULL, service VARCHAR(32) NOT NULL, device VARCHAR(12) NOT NULL,
    amount_minor BIGINT NOT NULL DEFAULT 0, currency VARCHAR(8) NOT NULL DEFAULT 'INR', created_at DATETIME(3) NOT NULL,
    INDEX conversion_period(created_at), INDEX conversion_user(user_id,service,event,created_at),
    INDEX conversion_session(service,device,session_id,created_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_rate_limits (
    key_hash CHAR(64) PRIMARY KEY, count INT NOT NULL, expires_at BIGINT NOT NULL, INDEX rate_expiry(expires_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_support_jobs (
    job_key VARCHAR(191) PRIMARY KEY, ticket_id INT NOT NULL, customer_version VARCHAR(64) NOT NULL,
    state VARCHAR(16) NOT NULL DEFAULT 'pending', reason VARCHAR(64) NULL, attempts INT NOT NULL DEFAULT 0,
    lease_token VARCHAR(36) NULL, lease_until BIGINT NOT NULL DEFAULT 0, available_at BIGINT NOT NULL,
    created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, INDEX support_due(state,available_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS hymn_operations_state (
    state_key VARCHAR(191) PRIMARY KEY, value_json LONGTEXT NOT NULL, updated_at BIGINT NOT NULL
  ) ENGINE=InnoDB`,
];

/** Durable limiter, shared by web processes. One transaction; never fails open. */
export async function operationsRateLimit(key: string, limit: number, windowSeconds: number) {
  const conn = await (await operationsPool()).getConnection();
  const now = Date.now(), expiry = now + windowSeconds * 1000;
  try {
    await conn.beginTransaction();
    // An upsert takes an exclusive row lock. INSERT IGNORE + lock upgrade can
    // deadlock when several requests encounter the same new key together.
    await conn.execute(`INSERT INTO hymn_rate_limits(key_hash,count,expires_at) VALUES (?,1,?)
      ON DUPLICATE KEY UPDATE count=IF(expires_at<=?,1,count+1),expires_at=IF(expires_at<=?,VALUES(expires_at),expires_at)`, [key, expiry, now, now]);
    const [rows] = await conn.execute<RowDataPacket[]>('SELECT count,expires_at FROM hymn_rate_limits WHERE key_hash=? FOR UPDATE', [key]);
    const count = Number(rows[0].count), expiresAt = Number(rows[0].expires_at);
    await conn.commit();
    return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds: Math.max(1, Math.ceil((expiresAt - now) / 1000)) };
  } catch (error) { await conn.rollback(); throw error; } finally { conn.release(); }
}
