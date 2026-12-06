const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { build } = require("esbuild");
const { chromium } = require("@playwright/test");

async function main() {
  const output = await fs.mkdtemp(path.join(os.tmpdir(), "hymn-header-presence-"));
  await build({
    stdin: {
      contents: 'import React,{useState} from "react"; import {createRoot} from "react-dom/client"; import {SiteHeader} from "./components/site-header";function Fixture(){const [signedIn,setSignedIn]=useState(false);return <><button id="toggle-auth" onClick={()=>setSignedIn(v=>!v)}>Toggle auth</button><SiteHeader user={signedIn?{sub:7,email:"ada@example.com",name:"Ada Artist",role:"customer",avatarUrl:null}:null}/></>}createRoot(document.getElementById("root")).render(<Fixture/>);',
      loader: "tsx",
      resolveDir: process.cwd()
    },
    bundle: true,
    external: ['/fonts/*', '/assets/*'],
    outfile: path.join(output, "header.js"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "next-fixture", setup(builder) {
      builder.onResolve({ filter: /^next\/(link|image|navigation)$/ }, args => ({ path: args.path, namespace: "fixture" }));
      builder.onResolve({ filter: /^@\/components\/theme-toggle$/ }, () => ({ path: "theme-toggle", namespace: "fixture" }));
      builder.onLoad({ filter: /^next\/link$/, namespace: "fixture" }, () => ({ contents: 'import React from "react"; export default function Link({children,...props}){return React.createElement("a",props,children)}', resolveDir: process.cwd() }));
      builder.onLoad({ filter: /^next\/image$/, namespace: "fixture" }, () => ({ contents: 'import React from "react"; export default function Image({fill,unoptimized,priority,fetchPriority,...props}){return React.createElement("img",props)}', resolveDir: process.cwd() }));
      builder.onLoad({ filter: /^next\/navigation$/, namespace: "fixture" }, () => ({ contents: 'export const useSearchParams=()=>new URLSearchParams();export const usePathname=()=>"/"; export const useRouter=()=>({push(){},refresh(){}});' }));
      builder.onLoad({ filter: /^theme-toggle$/, namespace: "fixture" }, () => ({ contents: 'import React from "react"; export function ThemeToggle(){return React.createElement("button",{"aria-label":"Theme"},"Theme")}', resolveDir: process.cwd() }));
    } }]
  });
  const browser=await chromium.launch({headless:true});
  try{for(const width of [390,1280]){const page=await browser.newPage({viewport:{width,height:800}});await page.route('**/*',route=>route.fulfill({contentType:route.request().resourceType()==='document'?'text/html':'application/json',body:route.request().resourceType()==='document'?'<div id="root"></div>':'{}'}));await page.goto('https://hymn.local/');await page.evaluate(()=>localStorage.setItem('hymn-beat-cart',JSON.stringify([{beatId:1,licenseType:'basic',price:99}])));await page.addScriptTag({path:path.join(output,'header.js')});await page.locator('#toggle-auth').waitFor();assert.equal(await page.locator('.site-cart-trigger').count(),0,'Guest cart is hidden');assert.equal(await page.getByRole('dialog',{name:'Shopping cart'}).count(),0);await page.locator('#toggle-auth').click();await page.locator('.site-cart-trigger').waitFor();assert.match(await page.locator('.site-cart-trigger').getAttribute('aria-label'),/1 item/);await page.locator('.site-cart-trigger').click();await page.getByRole('dialog',{name:'Shopping cart'}).waitFor();await page.locator('#toggle-auth').evaluate(el=>el.click());await page.waitForFunction(()=>!document.querySelector('.site-cart-trigger'));assert.equal(await page.getByRole('dialog',{name:'Shopping cart'}).count(),0,'Sign-out removes open drawer');assert.ok(await page.evaluate(()=>localStorage.getItem('hymn-beat-cart')),'Sign-out preserves saved selection');console.log(`PASS header guest/signed-in/sign-out cart visibility at ${width}px`);await page.close();}}
  finally{await browser.close();await fs.rm(output,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
