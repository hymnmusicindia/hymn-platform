import assert from 'node:assert/strict';
import { getDireNoteConfig } from '../lib/direnote/direnote-config';
import { getDireNoteIngestStatus, submitToDireNote } from '../lib/direnote/direnote-client';
import { direNoteV24Schemas } from '../lib/direnote/v24-contract';
import { requestDireNoteV24 } from '../lib/direnote/v24-client';

// v3.3 adds sandbox routing; preserve the v3.2 request shapes in both environments.
const keys = ['DIRENOTE_API_ENV', 'DIRENOTE_INGEST_ENDPOINT', 'DISTRIBUTOR_RELEASE_ENDPOINT', 'DIRENOTE_INGEST_STATUS_ENDPOINT', 'DIRENOTE_RELEASE_INFORMATION_ENDPOINT', 'DIRENOTE_REVENUE_REPORT_ENDPOINT', 'DIRENOTE_ARTIST_INFORMATION_ENDPOINT', 'DIRENOTE_SONGWRITER_INFORMATION_ENDPOINT', 'DIRENOTE_API_PIN', 'DIRENOTE_CLIENT_ID'] as const;
const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
async function main() {
  for (const key of keys) delete process.env[key];
  process.env.DIRENOTE_API_PIN = 'v33-fixture-pin';
  process.env.DIRENOTE_CLIENT_ID = 'v33-fixture-client';
  for (const environment of ['production', 'sandbox']) {
    process.env.DIRENOTE_API_ENV = environment;
    const origin = environment === 'sandbox' ? 'https://api-sandbox.direnotemedia.com' : 'https://api.direnotemedia.com';
    for (const configured of [false, true]) {
      for (const [key, endpoint] of [['DIRENOTE_INGEST_ENDPOINT','ingest_content'], ['DIRENOTE_INGEST_STATUS_ENDPOINT','ingest_status'], ['DIRENOTE_RELEASE_INFORMATION_ENDPOINT','check_release_status'], ['DIRENOTE_REVENUE_REPORT_ENDPOINT','check_revenue_report'], ['DIRENOTE_ARTIST_INFORMATION_ENDPOINT','check_artist'], ['DIRENOTE_SONGWRITER_INFORMATION_ENDPOINT','check_songwriter']] as const) {
        if (configured) process.env[key] = `https://api.direnotemedia.com/${endpoint}`;
        else delete process.env[key];
      }
      const config = getDireNoteConfig();
      for (const endpoint of [config.endpoint, config.ingestStatusEndpoint, config.releaseInformationEndpoint, config.revenueReportEndpoint, config.artistInformationEndpoint, config.songwriterInformationEndpoint]) assert.equal(new URL(endpoint).origin, origin);
      const requests: Array<{ path: string; body: Record<string, unknown> }> = [];
      const fetchImpl: typeof fetch = async (url, init) => {
        assert.equal(new URL(String(url)).origin, origin);
        assert.equal(init?.method, 'POST');
        const body = JSON.parse(String(init?.body));
        assert.equal(body.client_id, 'v33-fixture-client'); assert.equal(body.pin, 'v33-fixture-pin');
        const path = new URL(String(url)).pathname; requests.push({ path, body });
        return Response.json(path === '/ingest_content' ? { success: true, job_id: 'fixture-job', status: 'queued' } : { success: true, status: 'completed', result: { upc: '012345678905' } }, { status: path === '/ingest_content' ? 202 : 200 });
      };
      const ingest = await submitToDireNote({ idempotency_key: 'hymn:fixture:1' }, { fetchImpl });
      assert.equal(ingest.httpStatus, 202); assert.equal(ingest.data.job_id, 'fixture-job');
      const job = await getDireNoteIngestStatus({ jobId: 'fixture-job' }, { fetchImpl });
      assert.equal(job.data.result.upc, '012345678905');
      const update = await requestDireNoteV24('update_artist', { artist_id: 1, name: 'evenn0dd' }, { fetchImpl });
      assert.equal(update.success, true);
      const patch = requests.find(request => request.path === '/update_artist')!.body;
      assert.equal(patch.name, 'evenn0dd'); assert.equal('instagram_url' in patch, false); assert.equal('spotify_url' in patch, false);
    }
  }
  for (const value of ['', null]) assert.equal(direNoteV24Schemas.update_artist.safeParse({ artist_id: 1, instagram_url: value }).success, false, 'v3.3 forbids clearing the partner artist Instagram.');
  for (const field of ['spotify_url','apple_url','youtube_url']) for (const value of ['', null]) assert.equal(direNoteV24Schemas.update_artist.safeParse({ artist_id: 1, [field]: value }).success, true);
  process.env.DIRENOTE_API_ENV = 'sandbox'; process.env.DIRENOTE_INGEST_ENDPOINT = 'http://127.0.0.1:55440/ingest_content';
  assert.equal(getDireNoteConfig().endpoint, 'http://127.0.0.1:55440/ingest_content', 'Explicit local fixture hosts remain available.');
  console.log('PASS DNM v3.3: production/sandbox default and override routing, POST/auth, async 202/job result, name-only artist updates, Instagram non-clear and optional-link clears. No network requests.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => { for (const key of keys) { if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; } });
