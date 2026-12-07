import assert from "node:assert/strict";
import { adminNavigation, adminModuleAllowed, adminWorkspaceNavigation } from "../lib/admin-workspace-navigation";
import { consistentWorkspaceNavigation } from "../lib/workspace-navigation";
import { adminModuleKey, sectionItems, teamSectionFor } from "../lib/navigation-sections";

const expected = "overview notifications analytics manual-catalogue releases content-id-requests delivery updates distribution-services fraud referrals-admin growth revenue royalties earnings-entry reconciliation kyc managed-services artists client-cards-admin promotions playlist-reviews timed-playlists content newsletter operations reviews contracts support studio-admin agreement-studio contributors-admin campaign-redemptions leads-admin audit-admin email-admin webhooks-admin users team activity integrations settings".split(" ");
const permissions = ["system.manage", "users.read", "users.manage", "audit.read", "releases.read", "releases.review", "distribution.retry", "updates.review", "takedowns.review", "fraud.read", "wallets.adjust", "payouts.review", "royalties.import", "royalties.reconcile", "kyc.review", "services.manage"];
const full = adminNavigation(permissions);
assert.deepEqual(full.map(item => item.key).sort(), expected.sort(), "Every existing admin module must remain reachable");
assert.equal(new Set(full.map(item => item.group)).size, 6);
for (const access of [[], ...permissions.map(key => [key]), permissions]) {
  const visible = adminNavigation(access);
  assert(visible.every(item => adminModuleAllowed(item.key, access)));
  assert.deepEqual(sectionItems(visible, item => item.group).flatMap(section => section.items).map(item => item.key).sort(), visible.map(item => item.key).sort());
  assert.equal(visible.length, adminWorkspaceNavigation.filter(item => item.key !== "producers" && adminModuleAllowed(item.key, access)).length);
}
assert.equal(adminModuleKey("payments"), "revenue");
assert.equal(adminModuleKey("distribution-queue"), "releases");
assert.equal(adminModuleKey("producers"), "operations");
assert.equal(adminModuleAllowed("content-id-requests", ["releases.review"]), true);
assert.equal(adminModuleAllowed("content-id-requests", ["releases.read"]), false);
assert.equal(adminModuleAllowed("distribution-services", ["releases.read"]), true);
assert.equal(adminModuleAllowed("distribution-services", ["users.read"]), false);
assert.equal(adminModuleAllowed("agreement-studio", ["services.manage"]), true);
assert.equal(adminModuleAllowed("agreement-studio", ["users.read"]), false);
assert.equal(full.find(item=>item.key==="agreement-studio")?.href,"/admin/agreements");
const teamKeys = "work-station contacts team-queue consultations work overview availability tasks inbox projects chat emails customer-calls calendar creator-applications release-qc directory approvals reports audit settings referral acquisition".split(" ");
const team = sectionItems(teamKeys, teamSectionFor);
assert.equal(team.length, 6);
assert.deepEqual(team.flatMap(section => section.items).sort(), teamKeys.sort());
assert.deepEqual(["work-station", "contacts", "consultations", "work"].map(teamSectionFor), ["My day", "Customers", "Manage", "My day"]);
assert.equal(teamSectionFor("crm"), teamSectionFor("acquisition"));
assert.equal(teamSectionFor('leadership'), 'Manage');
for (const profile of ["customer", "producer"]) {
  const original = [
    { key: "overview", label: "Overview", group: "Home" },
    { key: "earnings", label: "Earnings", group: profile === "producer" ? "Business" : "Distribution" },
    { key: "payouts", label: "Payouts", group: "Distribution", href: "/payout" },
    { key: "profile", label: "Profile", group: "Account" },
    { key: "support", label: "Support", group: "Support" },
    { key: "settings", label: "Settings", group: "Account" },
    { key: "referral", label: "Referrals", group: "Account" },
  ];
  const merged = consistentWorkspaceNavigation(original);
  for (const item of original) assert(merged.some(next => next.key === item.key), `${profile}: ${item.key} must remain reachable`);
  assert.equal(new Set(merged.map(item => item.key)).size, merged.length);
  assert.equal(merged.find(item => item.key === "payouts")?.href, "/payout");
  assert.equal(merged.find(item => item.key === "earnings")?.group, "Money");
  assert.equal(merged.find(item => item.key === "settings")?.group, "Account & support");
}
console.log("PASS navigation consolidation: all admin modules reachable, simplified Team destinations, permission subsets, legacy aliases, and customer/producer financial, profile, referral and support modules preserved.");
