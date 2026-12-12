const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');

(async () => {
  const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).packages;
  for (const [name, version] of Object.entries({ mysql2: '3.25.0', flatted: '3.5.0', effect: '3.22.1', 'postcss-selector-parser': '6.1.5' })) {
    const matches = Object.entries(lock).filter(([key]) => key.endsWith(`/node_modules/${name}`) || key === `node_modules/${name}`);
    assert.ok(matches.length, name);
    assert.ok(matches.every(([, value]) => value.version === version), `${name} stays patched in every installed copy`);
  }
  const flatted = require('flatted');
  const cyclic = { title: 'HYMN' }; cyclic.self = cyclic;
  const restored = flatted.parse(flatted.stringify(cyclic));
  assert.equal(restored.self, restored);
  assert.doesNotThrow(() => flatted.parse('[{"a":"1"},null]'));
  assert.doesNotThrow(() => flatted.parse('[' + '['.repeat(10000) + '1' + ']'.repeat(10000) + ']'));

  const BaseConnection = require(path.join(path.dirname(require.resolve('mysql2')), 'lib/base/connection.js'));
  const connection = Object.create(BaseConnection.prototype);
  connection._sqlModeOverride = null;
  connection.config = { timezone: 'local', namedPlaceholders: false, noBackslashEscapes: true };
  connection.serverStatus = 0;
  const injection = "x' OR 1=1 -- ";
  assert.equal(connection.format('SELECT ? AS value', [injection]), "SELECT 'x'' OR 1=1 -- ' AS value");
  connection.config.noBackslashEscapes = false; connection.serverStatus = 512;
  assert.equal(connection.format('SELECT ? AS value', [injection]), "SELECT 'x'' OR 1=1 -- ' AS value", 'Server SQL mode is respected');

  const minimatchPath = require.resolve('minimatch', { paths: [path.dirname(require.resolve('@typescript-eslint/typescript-estree'))] });
  const { minimatch, Minimatch } = require(minimatchPath);
  assert.equal(minimatch('components/beat-listening-desk.tsx', '**/*.tsx'), true);
  assert.equal(new Minimatch('app/**/route.ts', { optimizationLevel: 2 }).match('app/api/beats/route.ts'), true);
  assert.equal(minimatch('private.env', '**/*.tsx'), false);

  const parser = require('postcss-selector-parser');
  assert.equal(parser().processSync('.a'.repeat(10000)), '.a'.repeat(10000));
  const postcss = require('postcss'), tailwind = require('tailwindcss');
  const css = await postcss([tailwind({ content: [{ raw: '<div class="flex hover:bg-white sm:grid-cols-2"></div>' }], corePlugins: { preflight: false } })]).process('@tailwind utilities;', { from: undefined });
  assert.match(css.css, /display: flex/); assert.match(css.css, /grid-template-columns/);
  const Schema = require('effect/Schema');
  const schema = Schema.TemplateLiteral(Schema.String, ':', Schema.String, ':', Schema.String, 'X');
  const start = performance.now();
  assert.equal(Schema.is(schema)(':'.repeat(10000)), false);
  assert.ok(performance.now() - start < 5000, 'Patched template-literal matching stays bounded');
  require('@prisma/config');
  console.log('PASS security dependencies: locked fixes, flatted deep/null/cyclic input, MySQL SQL-mode escaping, ESLint glob API compatibility, selector parsing, Tailwind compile, Effect matching and Prisma config load. No database/network accessed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
