const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');

(async () => {
  const out = path.resolve('.tmp/service-bundle-hydration');
  await fs.mkdir(out, { recursive: true });
  await build({
    stdin: { contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {BundleBuilder} from './components/bundle-builder';export const html=renderToStaticMarkup(<BundleBuilder/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', outfile: path.join(out, 'ssr.cjs'),
    plugins: [{ name: 'next-boundaries', setup(b) {
      b.onResolve({ filter: /^next\/(image|link)$/ }, a => ({ path: a.path, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path === 'next/image' ? `import React from 'react';export default function Image(props){return <img {...props}/>}` : `import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}`, loader: 'tsx', resolveDir: process.cwd() }));
    } }],
  });
  const { html } = require(path.join(out, 'ssr.cjs'));
  assert.equal((html.match(/<input[^>]*disabled=""/g) || []).length, 3);
  assert.equal((html.match(/<button[^>]*disabled=""/g) || []).length, 3);
  assert.match(html, /Request a team callback/);
  console.log('PASS server render: all selection controls disabled until hydration; default callback link remains available.');
})().catch(error => { console.error(error); process.exitCode = 1; });
