// Edge-case browser checks for the consultation authentication handoff.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const { chromium } = require('playwright');
const { textContrast } = require('./lib/text-contrast.cjs');

async function main() {
  const directory = path.resolve('.tmp/consultation-auth-ui');
  fs.mkdirSync(directory, { recursive: true });
  await build({
    stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';import {ConsultationPortal} from './components/consultation-portal';createRoot(document.getElementById('root')).render(<ConsultationPortal/>);`, resolveDir: process.cwd(), loader: 'tsx' },
    bundle: true,
    outfile: path.join(directory, 'bundle.js'),
    alias: { '@': process.cwd() },
    plugins: [{
      name: 'next-ui-stubs',
      setup(build) {
        build.onResolve({ filter: /^next\/(link|image|navigation)$/ }, args => ({ path: args.path, namespace: 'next-stub' }));
        build.onLoad({ filter: /.*/, namespace: 'next-stub' }, args => ({
          contents: args.path === 'next/link'
            ? `import React from 'react'; export default function Link({href,children,...props}){return <a href={href} {...props}>{children}</a>}`
            : args.path === 'next/image'
              ? `import React from 'react'; export default function Image(props){return <img {...props}/>} `
              : `export function useRouter(){return {push(){},refresh(){}}}`,
          loader: 'tsx', resolveDir: process.cwd()
        }));
      }
    }],
    loader: { '.module.css': 'local-css' },
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID': '"fixture-google-client"' }
  });
  const themeCss=fs.readFileSync('app/styles/theme-tokens.css','utf8');
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${themeCss}</style><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script src="/bundle.js"></script>`;
  const server = http.createServer((request, response) => {
    if (request.url === '/bundle.js' || request.url === '/bundle.css') {
      response.setHeader('Content-Type', request.url.endsWith('.css') ? 'text/css' : 'application/javascript');
      response.end(fs.readFileSync(path.join(directory, request.url.slice(1))));
    } else response.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
    page.on('pageerror', error => console.error('CONSULTATION_TEST_PAGE_ERROR', error.stack));
    page.on('console', message => { if (message.type() === 'error') console.error('CONSULTATION_TEST_CONSOLE_ERROR', message.text()); });
    await page.addInitScript(() => { window.process = { env: { NODE_ENV: 'production', NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'fixture-google-client' } }; });
    const googleStub = `window.google={accounts:{id:{initialize:c=>window.__googleCallback=c.callback,disableAutoSelect(){},renderButton:p=>{const b=document.createElement('button');b.textContent='Mock Google sign in';b.onclick=()=>window.__googleCallback({credential:'fixture-credential'});p.append(b)},prompt(){}}}};`;
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: googleStub }));
    let profileCalls = 0;
    await page.route('**/api/consultation?mode=profile', async route => {
      profileCalls++;
      if (profileCalls < 3) await route.fulfill({ status: 401, json: { error: 'Sign in to HYMN to continue.' } });
      else await route.fulfill({ status: 200, json: { account: { id: 17, name: 'Test Customer', email: 'customer@example.test', mobile: null } } });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Full name').fill('Test Customer');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByText('Continue with email').waitFor();
    assert.equal(await page.getByLabel('Your name').count(), 0, 'The account step reuses the name entered on step one.');
    assert.equal(await page.getByRole('link', { name: 'Back to HYMN' }).count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'The mobile header must not overflow.');

    await page.route('**/api/auth/email', async route => {
      const body = route.request().postDataJSON();
      await route.fulfill(body.action === 'request'
        ? { status: 202, json: { challenge: 'fixture-challenge', resendAfter: 30, message: 'Check your inbox.' } }
        : { status: 200, json: { signedIn: true, redirectPath: '/consultation' } });
    });
    await page.getByLabel('Email address').fill('customer@example.test');
    await page.getByRole('button', { name: 'Send me a code' }).click();
    await page.getByLabel('Six-digit code').fill('123456');
    await page.getByRole('button', { name: 'Verify & continue' }).click();
    await page.getByLabel('Phone number').waitFor();
    assert.equal(profileCalls, 3, 'A customer account can proceed after transient session-cookie propagation.');

    const googlePage = await browser.newPage({ viewport: { width: 390, height: 780 } });
    await googlePage.addInitScript(() => { window.process = { env: { NODE_ENV: 'production', NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'fixture-google-client' } }; });
    await googlePage.route('https://accounts.google.com/gsi/client', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: googleStub }));
    let googleProfileCalls = 0;
    await googlePage.route('**/api/consultation?mode=profile', async route => {
      googleProfileCalls++;
      await route.fulfill(googleProfileCalls < 3
        ? { status: 401, json: { error: 'Sign in to HYMN to continue.' } }
        : { status: 200, json: { account: { id: 18, name: 'Google Member', email: 'google@example.test', mobile: null } } });
    });
    await googlePage.goto(`http://127.0.0.1:${server.address().port}`);
    await googlePage.getByRole('button', { name: 'Next' }).click();
    await googlePage.getByLabel('Full name').fill('Google Member');
    await googlePage.getByRole('button', { name: 'Continue' }).click();
    let googleAttempts = 0;
    await googlePage.route('**/api/auth/google', async route => {
      googleAttempts++;
      if (googleAttempts === 1) await route.fulfill({ status: 503, json: { error: 'Google sign-in is temporarily unavailable.' } });
      else await route.fulfill({ status: 200, json: { user: {}, redirectPath: '/consultation' } });
    });
    await googlePage.getByRole('button', { name: 'Mock Google sign in' }).click();
    await googlePage.getByText('Google sign-in is temporarily unavailable.').waitFor();
    assert.equal(await googlePage.getByText('Continue with HYMN').count(), 1, 'A Google failure remains on the account step and shows the real error.');
    await googlePage.getByRole('button', { name: 'Mock Google sign in' }).click();
    await googlePage.getByLabel('Phone number').waitFor();
    assert.equal(googleAttempts, 2, 'Google can be retried after a failed response.');
    assert.equal(googleProfileCalls, 3, 'A Google-authenticated member can proceed after transient session-cookie propagation.');
    await googlePage.getByLabel('Phone number').fill('9876543210');
    await googlePage.getByRole('button', { name: 'Continue' }).click();
    await googlePage.getByRole('button', { name: /Distribution of Songs/ }).click();
    const futureSlot=new Date(Date.now()+86400000).toISOString(),slotDate=futureSlot.slice(0,10);
    await googlePage.route('**/api/consultation?mode=slots',route=>route.fulfill({json:{dates:[{date:slotDate,slots:[futureSlot]}]}}));
    await googlePage.getByRole('button', { name: 'Next' }).click();
    await googlePage.getByText(/We recheck availability when you submit/).waitFor();
    await googlePage.getByLabel('Available time (IST)').selectOption(futureSlot);
    assert.equal(await googlePage.getByLabel('Available time (IST)').getAttribute('required'), '');
    for(const theme of ['dark','light']){await googlePage.evaluate(t=>document.documentElement.dataset.theme=t,theme);for(const control of await googlePage.locator('button:not(:disabled),select,label,p').all()){if(!await control.isVisible())continue;const result=await control.evaluate(textContrast);assert.ok(result.ratio>=4.5,theme+' callback contrast '+JSON.stringify(result));}assert.equal(await googlePage.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}
    let submittedCallback;
    await googlePage.route('**/api/consultation', async route => {
      submittedCallback = route.request().postDataJSON().callbackAt;
      await route.fulfill({ status: 201, json: { id: 'fixture-request', fullName: 'Google Member', email: 'google@example.test', phone: '+919876543210', interests: ['DISTRIBUTION'], preferredCallback: submittedCallback, status: 'ASSIGNED', assigned: true } });
    });
    await googlePage.getByRole('checkbox').nth(0).check();
    await googlePage.getByRole('button', { name: 'Request my free consultation' }).click();
    await googlePage.getByText('PREFERRED CALLBACK').waitFor();
    assert.ok(submittedCallback && new Date(submittedCallback).getTime() > Date.now(), 'The chosen local preference is submitted as a future instant.');
    assert.equal(await googlePage.getByText(/Awaiting scheduling confirmation/).count(), 1, 'An assigned request is not presented as a confirmed appointment.');
    const arPage = await browser.newPage({viewport:{width:390,height:844}});
    await arPage.addInitScript(()=>{window.process={env:{NODE_ENV:'production',NEXT_PUBLIC_GOOGLE_CLIENT_ID:'fixture-google-client'}};});
    await arPage.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'application/javascript',body:googleStub}));
    await arPage.route('**/api/consultation?mode=profile',route=>route.fulfill({json:{account:{id:17,name:'Studio Artist',email:'studio@example.test',mobile:null}}}));
    await arPage.route('**/api/consultation?mode=slots',route=>route.fulfill({json:{dates:[{date:slotDate,slots:[futureSlot]}]}}));
    let arRequest,paid=false,creates=0;
    await arPage.addInitScript(()=>{window.Razorpay=class{constructor(options){this.options=options;}open(){if(!window.arAttempt){window.arAttempt=1;this.options.modal.ondismiss();return;}this.options.handler({razorpay_order_id:'order_ar',razorpay_payment_id:'pay_ar',razorpay_signature:'fixture'});}};});
    await arPage.route('**/api/consultation/payment',async route=>{const data=route.request().postDataJSON();if(data.action==='recover')return route.fulfill({json:{confirmation:null}});if(data.action==='create'){arRequest=data.draft;creates++;return route.fulfill({json:{orderId:'order_ar',key:'fixture',amount:140000,currency:'INR',quote:{hours:3},customer:{name:'Studio Artist',email:'studio@example.test'}}});}paid=true;return route.fulfill({json:{confirmation:{id:'ar-fixture',fullName:'Studio Artist',email:'studio@example.test',phone:'+919876543210',interests:arRequest.interests,preferredCallback:arRequest.callbackAt,status:'ASSIGNED',assigned:true,pricing:{service:'ARTIST_DEVELOPMENT',currency:'INR',hourlyRateMinor:60000,additionalHourlyRateMinor:40000,hours:3,sessionMinutes:180,amountMinor:140000,version:'ar-inr-600-400-v2',paymentStatus:'PAID'}}}});});
    await arPage.goto(`http://127.0.0.1:${server.address().port}/consultation?intent=artist-development&track=After+the+rain`);
    await arPage.getByRole('button',{name:'Next',exact:true}).click();await arPage.getByLabel('Full name').fill('Studio Artist');await arPage.getByRole('button',{name:'Continue',exact:true}).click();await arPage.getByLabel('Phone number').fill('9876543210');await arPage.getByRole('button',{name:'Continue',exact:true}).click();
    assert.equal(await arPage.getByRole('button',{name:/A&R & Artist Development/}).getAttribute('aria-pressed'),'true');
    assert.match(await arPage.getByLabel('Tell us what you are looking for.').inputValue(),/After the rain.*action plan/);
    await arPage.getByRole('button',{name:'Next',exact:true}).click();await arPage.getByLabel('Available time (IST)').selectOption(futureSlot);await arPage.getByRole('checkbox').nth(0).check();
    await arPage.getByLabel('Session duration').selectOption('3');await arPage.getByText('Total ₹1400',{exact:true}).waitFor();
    const payButton=arPage.getByRole('button',{name:'Pay ₹1400 & request session',exact:true});await payButton.click();assert.equal(arRequest,undefined,'No checkout before fee acceptance');
    await arPage.getByRole('checkbox',{name:/I agree to pay/}).check();await payButton.click();await arPage.getByText(/Checkout closed/).waitFor();assert.equal(paid,false,'Closing checkout does not confirm a payment');
    await payButton.click();await arPage.getByText('PAYMENT CONFIRMED',{exact:true}).waitFor();assert.equal(creates,2);assert.equal(paid,true);
    assert.ok(arRequest.interests.includes('ARTIST_DEVELOPMENT'));assert.match(arRequest.otherRequirement,/After the rain/);assert.equal(arRequest.consent,true);assert.equal(arRequest.arFeeConsent,true);assert.equal(arRequest.arHours,3);assert.equal(arRequest.arPricingVersion,'ar-inr-600-400-v2');await arPage.getByText('₹1,400 / 180 minutes',{exact:true}).waitFor();await arPage.close();
    console.log('PASS consultation auth UI: account handoff, available IST slots, consent, confirmation, responsive themes, and Studio A&R context through submission.');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
