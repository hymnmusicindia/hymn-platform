const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { build } = require('esbuild');

(async () => {
  const out = path.resolve('.tmp/service-bundle-hydration');
  await fs.mkdir(out, { recursive: true });
  await build({
    stdin: { contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {BundleBuilder} from './components/bundle-builder';export const html=renderToStaticMarkup(<BundleBuilder catalog={{beats:[],engineers:[],unavailable:false}} signedIn={false} creditBalance={0} releaseFlow={null} purchases={[]} resume={false} distributionCovered={false} resumedBasePrice={99}/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', outfile: path.join(out, 'ssr.cjs'),
    plugins: [{ name: 'next-boundaries', setup(b) {
      b.onResolve({filter:/^\/(fonts|assets)\//},a=>({path:a.path,external:true}));
      b.onResolve({ filter: /^next\/(image|link)$/ }, a => ({ path: a.path, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, a => ({ contents: a.path === 'next/image' ? `import React from 'react';export default function Image(props){return <img {...props}/>}` : `import React from 'react';export default function Link({children,...props}){return <a {...props}>{children}</a>}`, loader: 'tsx', resolveDir: process.cwd() }));
    } }],
  });
  const { html } = require(path.join(out, 'ssr.cjs'));
  assert.equal((html.match(/<input[^>]*disabled=""/g) || []).length, 4);
  assert.ok((html.match(/<button[^>]*disabled=""/g) || []).length >= 5);
  assert.match(html, /What would you like help with/);assert.doesNotMatch(html, /Your combination/);
  console.log('PASS server render: four service controls disabled until hydration; first screen shows one clear preference question.');
})().catch(error => { console.error(error); process.exitCode = 1; });
