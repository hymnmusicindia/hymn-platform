import assert from 'node:assert/strict';
import { BUNDLE_SERVICES, bundleConsultationContext, bundleConsultationHref, normalizeBundleServices, recommendBundle } from '../lib/service-bundles';

const ids = BUNDLE_SERVICES.map(service => service.id);
for (let mask = 0; mask < 2 ** ids.length; mask++) {
  const selected = ids.filter((_, i) => mask & (1 << i));
  const bundle = recommendBundle(selected);
  assert.deepEqual(bundle.services, selected);
  assert.equal(bundle.isBundle, selected.length > 1);
  assert.ok(bundle.title);
  assert.deepEqual(recommendBundle([...selected].reverse()), bundle);
  assert.deepEqual(normalizeBundleServices([...selected, ...selected, 'unknown']), selected);
  const url = new URL(bundleConsultationHref(selected), 'https://hymn.test');
  assert.equal(url.pathname, '/consultation');
  const context = bundleConsultationContext(url.searchParams.get('bundle'));
  if (!selected.length) { assert.equal(context, null); continue; }
  assert.deepEqual(context?.interests, BUNDLE_SERVICES.filter(service => selected.includes(service.id)).map(service => service.interest));
  assert.ok(context!.note.length < 600);
  assert.match(context!.note, /confirm the licence, package price/);
}
assert.equal(bundleConsultationContext('unknown,<script>,price=0'), null);
assert.deepEqual(bundleConsultationContext('beat,beat,unknown'), bundleConsultationContext('beat'));
assert.equal(bundleConsultationContext('BEAT'), null);
assert.equal(bundleConsultationContext('x'.repeat(5000)), null);
console.log('PASS: all 16 selections, order independence, duplicates, unknown IDs, empty selection, bounded CRM context and URL round trips.');
