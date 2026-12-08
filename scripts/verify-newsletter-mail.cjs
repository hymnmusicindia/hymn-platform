const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, mocks, env = {}) {
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const context = { exports: {}, Buffer, process: { env }, require: name => {
    if (name === "server-only") return {};
    if (name in mocks) return mocks[name];
    throw Error(`Unexpected dependency: ${name}`);
  } };
  vm.runInNewContext(source, context);
  return context.exports;
}

async function main() {
  const newsletter = load("lib/newsletter.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/public-app-url": { getPublicAppUrl: () => "https://hymn.example" }
  });
  const plain = newsletter.newsletterEmail({
    subject: "A personal note",
    message: "Hey Artist,\n\nThanks for choosing HYMN.",
    unsubscribeToken: "fixture-token",
    ctaLabel: "Message me on WhatsApp",
    ctaUrl: "https://wa.me/918793643228",
    plainText: true
  });
  assert.equal("html" in plain, false, "Plain format omits HTML entirely");
  assert.match(plain.text, /Hey Artist,\n\nThanks for choosing HYMN\./);
  assert.match(plain.text, /Message me on WhatsApp: https:\/\/wa\.me\/918793643228/);
  assert.match(plain.text, /Unsubscribe: https:\/\/hymn\.example\/newsletter\/unsubscribe\?token=fixture-token/);

  const accountCampaign = load("lib/registered-user-campaign.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/env": { getUserSessionSecret: () => "fixture-secret" },
    "@/lib/public-app-url": { getPublicAppUrl: () => "https://hymn.example" }
  });
  const accountPlain = accountCampaign.founderThankYouEmail({ userId: 41, recipientName: "Sam", subject: "Thank you", message: "Hey {username},\n\nThanks for joining HYMN.", ctaLabel: "WhatsApp Aditya", ctaUrl: "https://wa.me/918793643228", format: "plain_text" });
  assert.equal("html" in accountPlain, false, "Registered-user plain format omits HTML entirely");
  assert.match(accountPlain.text, /Hey Sam,/);
  assert.match(accountPlain.text, /WhatsApp Aditya: https:\/\/wa\.me\/918793643228/);
  assert.match(accountPlain.text, /Unsubscribe from promotional emails: https:\/\/hymn\.example\/newsletter\/unsubscribe\?token=account-marketing%3A41%3A/);
  const metadata = accountCampaign.readRegisteredUserCampaign(JSON.stringify({ kind: "registered_user_campaign_v1", userIds: [41], theme: "founder_thank_you", format: "plain_text" }));
  assert.equal(metadata.format, "plain_text");

  const designed = newsletter.newsletterEmail({ subject: "Button test", message: "", unsubscribeToken: "fixture-token", ctaLabel: "Open link", ctaUrl: "https://example.com" });
  assert.match(designed.html, /Open link/);
  assert.doesNotMatch(designed.html, /Contact HYMN on WhatsApp/);

  let transportInput;
  const env = { EMAIL_ENABLED: "true", SMTP_USER: "sender@example.com", SMTP_APP_PASSWORD: "fixture-password" };
  const mail = load("lib/email/email-client.ts", {
    nodemailer: { createTransport: () => ({ sendMail: async input => { transportInput = input; return { accepted: [input.to], messageId: "fixture-message" }; } }) },
    "@/lib/customer-message": { customerBrandText: value => value },
    "@/lib/public-app-url": { getPublicAppUrl: () => "https://hymn.example" }
  }, env);
  const result = await mail.getEmailClient().emails.send({ from: "sender@example.com", to: "artist@example.com", subject: "Plain", text: plain.text });
  assert.equal(result.data.id, "fixture-message");
  assert.equal(transportInput.html, undefined, "SMTP sends text/plain without an HTML alternative");
  assert.equal(transportInput.text, plain.text);
  console.log("PASS: plain-text newsletter body, WhatsApp URL, unsubscribe link, designed button rendering and text-only SMTP transport. No real email sent.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
