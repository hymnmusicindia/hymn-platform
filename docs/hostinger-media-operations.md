# Media observations on Hostinger MySQL

Beat replay aggregates/contribution profiles and Spotify playlist observations/backoff use the separate Hostinger operations database after verified activation. Financial records, purchases, rights, approved playlist listings, account access and release records stay in PostgreSQL. Existing operations credentials remain outside the repository and public web root.

## Deployment and cutover

1. Deploy the code containing `mediaOperationsMode` and confirm the production build completed. Until the migration marker exists, these two features continue using their existing PostgreSQL histories.
2. Run `verify-hostinger-media.ts` against Hostinger. It creates isolated fixture keys, checks actual MySQL transaction behavior, then removes only its fixtures. It does not contact Spotify or send email.
3. Run `migrate-hostinger-media-operations.ts` on the server with the production runtime environment. For standalone Node probes, bundle using esbuild with external packages and remove the `server-only` marker; set `NODE_PATH` to the deployed app's dependencies. Keep scripts and logs in private storage. Do not run the migration before the guarded application is deployed.
4. The script acquires an exclusive MySQL named lock and sets `media-observations-v1` to `copying`. Replay highlight reads/writes and playlist graph reads temporarily return unavailable; normal audio playback, buying, distribution and support are unaffected. In-flight playlist collection rechecks the marker before saving. A 60-second drain precedes copying.
5. It copies in batches of 250, compares every copied JSON value (and playlist identity/action/timestamp), and reconciles source and destination counts. Only successful verification changes the marker to `ready`. Source history is retained. Normal operation then uses MySQL for these observations, with no automatic PostgreSQL fallback on a MySQL failure.

## Recovery

A failed migration leaves the marker at `copying`; inspect the private log and resume the same script. Upserts are idempotent while observation writes are paused. A concurrent migration cannot acquire the lock. A rerun after `ready` exits without copying old rows over live data.

Do not delete or downgrade the marker or roll back to code unaware of it after activation: PostgreSQL history no longer receives new observations. A reverse migration requires pausing writers, copying and verifying current MySQL data back to PostgreSQL first. During a MySQL outage, restore the Hostinger database/service; never split writes between stores. The retained Neon source is a pre-cutover recovery copy, not a current backup of future MySQL activity.

## Verification

- `node --conditions=react-server scripts/verify-media-operations-routing.cjs`
- `node --conditions=react-server scripts/verify-media-migration.cjs`
- `node scripts/verify-playlist-growth.cjs`
- `node scripts/verify-beat-replay-api.cjs`
- Real server fixture: `scripts/verify-hostinger-media.ts`
- TypeScript check and production build before activation.

No fixed cost-saving percentage is assumed. These changes remove the observation queries/transactions from Neon; the affected endpoints still check authoritative media/listing access there.
