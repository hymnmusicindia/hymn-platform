const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
function load(file, mocks = {}, env = {}) {
  const output = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const context = { exports: {}, Buffer, console, process: { env }, require: name => {
    if (name === "server-only") return {};
    if (name === "@/lib/customer-message") return load("lib/customer-message.ts");
    assert.ok(name in mocks, `Unexpected dependency ${name}`);
    return mocks[name];
  } };
  vm.runInNewContext(output, context);
  return context.exports;
}
async function main() {
  let options, sent;
  const env = { EMAIL_ENABLED: "true", EMAIL_PROVIDER: "smtp", SMTP_USER: "sender@example.com", SMTP_APP_PASSWORD: "abcd efgh ijkl mnop" };
  const client = load("lib/email/email-client.ts", {
    nodemailer: { createTransport: config => { options = config; return { sendMail: async input => { sent = input; return { accepted: [input.to], messageId: "smtp-test" }; } }; } },
    "@/lib/public-app-url": { getPublicAppUrl: () => "https://example.com" }
  }, env);
  const input = { from: "sender@example.com", to: "buyer@example.com", subject: "Test", html: "<p>Test</p>", text: "Test", attachments: [{ filename: "beat.mp3", content: Buffer.from("music"), contentType: "audio/mpeg" }] };
  assert.equal((await client.getEmailClient().emails.send(input)).data.id, "smtp-test");
  assert.equal(options.secure, true);
  assert.equal(options.requireTLS, true);
  assert.equal(options.auth.pass, "abcdefghijklmnop");
  assert.equal(sent.attachments[0].content.toString(), "music");
  env.SMTP_PORT = "587";
  await client.getEmailClient().emails.send(input);
  assert.equal(options.secure, false);
  assert.equal(options.requireTLS, true);
  await client.getEmailClient().emails.send({ from: "sender@example.com", to: "buyer@example.com", subject: "Plain text", text: "A simple message" });
  assert.equal(sent.html, undefined, "Plain-text transport must omit HTML entirely");
  assert.equal(sent.text, "A simple message");
  env.EMAIL_ENABLED = "false";
  assert.equal(client.getEmailClient(), null);

  const templates = load("lib/email/email-templates.ts", { "@/lib/public-app-url": { getPublicAppUrl: () => "https://example.com" } });
  const html = templates.emailLayout({ title: "<script>bad</script>", body: "A & B", ctaLabel: "Open", ctaUrl: "https://example.com/?a=1&b=2", timelineStep: 2, sections: [{ title: "What next?", body: "Wait for us." }] });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("A &amp; B"));
  assert.ok(html.includes('role="presentation"'));
  assert.ok(html.includes("https://example.com/assets/hymn-music-logo-white.png"));
  assert.ok(html.includes("What next?"));
  const blockHtml = templates.emailLayout({ title: "Under review", greeting: "Hi Deepit,", body: "", ctaLabel: "", ctaUrl: "https://example.com/dashboard", blocks: [
    { type: "paragraph", text: "First paragraph\nSecond line <script>" },
    { type: "button", label: "View release", url: "https://example.com/release?a=1&b=2" },
    { type: "notice", text: "UPC: 123\nPending" },
    { type: "button", label: "Unsafe", url: "javascript:alert(1)" }
  ] });
  assert.ok(blockHtml.includes("First paragraph<br>Second line &lt;script&gt;"));
  assert.ok(blockHtml.indexOf("First paragraph") < blockHtml.indexOf("View release"));
  assert.ok(blockHtml.indexOf("View release") < blockHtml.indexOf("UPC: 123"));
  assert.ok(blockHtml.includes("release?a=1&amp;b=2"));
  assert.ok(!blockHtml.includes("javascript:"));
  assert.ok(!blockHtml.includes("Unsafe"));
  assert.ok(templates.emailText({ title: "Test", body: "", ctaLabel: "", ctaUrl: "", blocks: [{ type: "button", label: "View", url: "https://example.com" }] }).includes("View: https://example.com"));

  const newsletter = load("lib/newsletter.ts", { "node:crypto": require("node:crypto"), "@/lib/public-app-url": { getPublicAppUrl: () => "https://example.com" } });
  const plainCampaign = newsletter.newsletterEmail({ subject: "Hello", message: "Hey there,\n\nA plain message.", unsubscribeToken: "test-token", ctaLabel: "Message me", ctaUrl: "https://wa.me/918793643228", plainText: true });
  assert.equal("html" in plainCampaign, false, "Plain-text campaigns must not render HTML");
  assert.match(plainCampaign.text, /Hey there,\n\nA plain message\./);
  assert.match(plainCampaign.text, /Message me: https:\/\/wa\.me\/918793643228/);
  assert.match(plainCampaign.text, /Unsubscribe: https:\/\/example\.com\/newsletter\/unsubscribe\?token=test-token/);

  let purchase = { user: { email: "buyer@example.com" }, licenseType: "mp3", licenseAsset: { id: 1, byteSize: 3 }, beat: { deliverableAsset: { id: 2, byteSize: 4, mimeType: "audio/wav" } } };
  let reads = 0;
  const attachment = load("lib/email/purchase-attachments.ts", {
    "../beat-requested-file-validation":{verifyRequestedBeatFile:async()=>{}},
    "../beat-file-fulfilment":{purchaseDelivery:async()=>({purchase,ready:true,asset:purchase.beat.deliverableAsset})},
    "../beat-delivery-identity":{assertMasterIdentity(){},assertLicenceAsset(){},verifyAgreementBytes:async()=>{},agreementIdentity:()=>"fixture"},
    "node:crypto":require("node:crypto"),
    "../beat-sample-evidence": { purchasedSampleAgreements: async () => [], readPurchasedSampleAgreement: async () => { throw Error("Unexpected sample agreement read"); } },
    "../beat-licence-terms": load("lib/beat-licence-terms.ts", { "./beat-special-terms": { beatSpecialTermsSchema: { parse: value => value }, specialTermsClauses: () => [] } }),
    "@/lib/prisma": { prisma: { beatPurchase: { findFirst: async query => { assert.equal(query.where.hasAccess, true); assert.equal(query.where.userId, 7); return purchase; } } } },
    "@/lib/private-storage": { localPrivateStorage: { createAuthorizedRead: async ({ assetId, requesterUserId, isAdmin }) => { assert.equal(requesterUserId, 7); assert.equal(isAdmin, false); reads++; return { bytes: Buffer.from("123"), fileName: String(assetId), mimeType: "application/octet-stream" }; } } }
  });
  assert.equal((await attachment.purchaseAttachments(8, 7, "other@example.com")).length, 0);
  assert.equal(reads, 0);
  assert.equal((await attachment.purchaseAttachments(8, 7, "buyer@example.com")).length, 1);
  purchase.licenseType = "wav";
  assert.equal((await attachment.purchaseAttachments(8, 7, "buyer@example.com")).length, 2);
  purchase.beat.deliverableAsset.byteSize = 11 * 1024 * 1024;
  assert.equal((await attachment.purchaseAttachments(8, 7, "buyer@example.com")).length, 1);
  purchase = null;
  assert.equal((await attachment.purchaseAttachments(8, 7, "buyer@example.com")).length, 0);
  const logs = new Map();
  let sends = 0;
  let fail = false;
  const sender = load("lib/email/send-transactional-email.ts", {
    zod: require("zod"),
    "@/lib/prisma": { prisma: { emailLog: {
      findUnique: async ({ where }) => where.eventKey ? logs.get(where.eventKey) : [...logs.values()].find(log => log.id === where.id),
      create: async ({ data }) => { const row = { ...data, id: logs.size + 1 }; logs.set(data.eventKey, row); return row; },
      update: async ({ where, data }) => { const row = [...logs.values()].find(log => log.id === where.id); Object.assign(row, data); return row; }
    } } },
    "@/lib/email/email-client": { getEmailConfig: () => ({ enabled: true, provider: "smtp", from: input.from }), getEmailClient: () => ({ emails: { send: async () => { sends++; if (fail) throw Error("Provider unavailable"); return { data: { id: "sent" }, error: null }; } } }) },
    "@/lib/email/purchase-attachments": { purchaseAttachmentManifest:async()=>({}), purchaseAttachments: async () => [] }
  });
  const event = { ...input, template: "test", eventKey: "unique" };
  assert.equal((await sender.sendTransactionalEmail(event)).status, "sent");
  assert.equal((await sender.sendTransactionalEmail(event)).status, "duplicate_skipped");
  assert.equal(sends, 1);
  const plainEvent = { to: "buyer@example.com", subject: "Plain text", template: "newsletter_campaign", text: "Just the message and link.", eventKey: "plain-only", entityType: "newsletter_campaign", entityId: 3 };
  fail = true;
  assert.equal((await sender.sendTransactionalEmail(plainEvent)).status, "failed");
  assert.deepEqual({ ...logs.get("plain-only").payload }, { text: "Just the message and link." });
  fail = false;
  assert.equal((await sender.retryTransactionalEmail(logs.get("plain-only").id)).status, "sent", "Text-only email logs remain retryable");
  assert.equal(logs.get("plain-only:retry:1").payload.html, undefined);
  fail = true;
  assert.equal((await sender.sendTransactionalEmail({ ...event, eventKey: "failure" })).status, "failed");
  assert.equal(logs.get("failure").status, "failed");
  console.log("PASS: SMTP routing, TLS, password normalization, disabled mode, HTML escaping, attachment ownership, tiers, size limits, deduplication and failure logging. No real email sent.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
