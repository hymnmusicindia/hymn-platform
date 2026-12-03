const fs = require('node:fs');
const root = 'artifacts/page-composition';
const previous = JSON.parse(fs.readFileSync('docs/page-composition-inventory.json', 'utf8'));
const phases = ['before','after','populated','integration','member','configuration','refined','visitor'];
const runs = Object.fromEntries(phases.filter(p => fs.existsSync(`${root}/${p}.json`)).map(p => [p,JSON.parse(fs.readFileSync(`${root}/${p}.json`,'utf8'))]));
const all = Object.values(runs).flat();
const externalAdminKeys=[...fs.readFileSync('lib/admin-workspace-navigation.ts','utf8').matchAll(/\{[^{}]*\bkey:\s*"([^"]+)"[^{}]*\}/g)].filter(m=>/\bhref\s*:/.test(m[0])).map(m=>m[1]);
const matchPage = route => previous.pages.find(p => new RegExp('^'+p.route.replace(/[.*+?^${}()|\\]/g,'\\$&').replace(/\[[^\]]+\]/g,'[^/]+')+'$').test(route.split('?')[0]));
const patterns = [
  { routes:['/studio?view=projects'],before:'Incomplete visual composition',problems:['Text-only empty panel','No project search or status grouping'],composition:'Equipment-led first use; searchable project library with real status, due date, deliveries and revisions.',assets:['Original studio SVG','Decorative project equipment motif'] },
  { routes:['/studio','/dashboard','/dashboard/customer','/producer/dashboard','/producer-dashboard'],before:'Significant layout improvement required',problems:['Promotion competes with actual work','Zero-only customer metrics/pipeline','Duplicate sibling keys can repeat next-action regions'],composition:'Adaptive onboarding or actual work, continue-project records, distinct sibling keys.',assets:['Original record/studio SVG','Existing customer covers with fallback'] },
  { routes:['/studio?tab=releases'],before:'Incomplete visual composition',problems:['Empty release block lacks a creation action'],composition:'Record collection drawing and release creation; separate search recovery.',assets:['Original record collection SVG'] },
  { routes:['/library','/library?view=files','/library?view=purchases','/dashboard/purchases'],before:'Significant layout improvement required',problems:['Generic folder first use','Failed data load can also display onboarding','Broken cover fallback absent'],composition:'Collection-led first use, relevant action, error/empty separation and resilient artwork.',assets:['Original collection/search SVG','Existing resized artwork'] },
  { routes:['/studio?view=engineers'],before:'Minor refinement required',problems:['Empty roster described as failed filters'],composition:'Separate empty-roster, filtered and failed-request states.',assets:['Original studio/search SVG'] },
  { routes:['/admin/leads','/admin/payout-profiles','/admin/managed-services'],before:'Incomplete visual composition',problems:['Header-only queue when records are absent'],composition:'Concise operational queue state retaining existing disclosures and review controls.',assets:['Existing Lucide contextual icons'] },
];
function compact(row) {
  return {width:row.width,status:row.status,destination:row.destination,overflow:row.overflow,errorPage:row.errorPage||row.headings?.some(h=>/couldn.t load this page/i.test(h))||false,prerequisitePage:row.headings?.some(h=>/not enabled|isn.t available|not available yet|unavailable|set up your storefront/i.test(h))||false,...(row.error?{error:row.error}:{})};
}
function screenshots(phase,route) {
  return [390,1440].map(width=>{
    const name=`${phase}-${route.replace(/[^a-z0-9]/gi,'_')}-${width}`;
    const published=`docs/previews/page-composition/${name}.webp`;
    const raw=`${root}/${name}.png`;
    return fs.existsSync(published)?published:fs.existsSync(raw)?raw:null;
  }).filter(Boolean);
}
const views=[...new Set(all.map(r=>r.route))].map(route=>{
  const checks=Object.fromEntries(Object.entries(runs).map(([phase,rows])=>[phase,rows.filter(r=>r.route===route).map(compact)]).filter(([,rows])=>rows.length));
  const latest=checks.refined||checks.configuration||checks.member||checks.integration||checks.populated||checks.after||checks.visitor||[];
  const redirected=latest.length>0&&latest.every(r=>r.destination&&r.destination!==route.split('?')[0]);
  const unavailable=latest.some(r=>r.error||r.errorPage||r.prerequisitePage||r.status>=400);
  const navigationProbe=route.startsWith('/admin?tab=')&&externalAdminKeys.includes(new URL(route,'http://fixture.test').searchParams.get('tab'));
  const known=patterns.find(p=>p.routes.includes(route));
  const admin=route.startsWith('/admin')&&route!=='/admin/login';
  return {
    route,source:matchPage(route)?.file||null,
    role:admin?'Legacy administrator fixture':route.startsWith('/producer')?'Producer fixture':route.startsWith('/team')?'Internal Team fixture (owner; separate member run where recorded)':route.includes('reviewView=curator')?'Customer / curator capability fixture':/^\/(studio|dashboard|library|licenses|analytics|payout|calendar)/.test(route)?'Authenticated customer / engineer fixture':'Visitor',
    classificationBefore:known?.before||(admin?'Critical redesign required (shared filled-action contrast)':null),
    classificationAfter:redirected||unavailable||navigationProbe?null:known||admin?'Production-ready':null,
    classificationScope:'Only recorded role/data/viewport states; no exhaustive interaction certification.',
    confirmedProblems:known?.problems||(admin?['Admin filled-action foreground overrides contrasting token']:[]),
    proposedComposition:known?.composition||(admin?'Retain the operational composition; restore visible filled-action labels.':'Retain existing composition unless a confirmed defect warrants change.'),
    visualAssets:known?.assets||[],
    implementationStatus:known||admin?'Implemented shared or page-specific presentation fix':'Unmodified',
    inspectionStatus:navigationProbe?'Navigation-key probe; this key uses a dedicated route, not a separate supported query view':redirected?'Alias or access/prerequisite destination captured':unavailable?'Inspection has runtime, prerequisite or navigation limitations':latest.length?'Rendered viewport samples captured':'Not rendered',
    screenshots:Object.fromEntries(Object.keys(checks).map(phase=>[phase,screenshots(phase,route)])),checks,
  };
});
const pages=previous.pages.map(({route,file,dynamic})=>({route,file,dynamic,views:views.filter(v=>matchPage(v.route)?.route===route).map(v=>v.route),inspectionStatus:views.some(v=>matchPage(v.route)?.route===route)?'See recorded view evidence':'Requires valid development fixture / additional inspection'}));
const summary=Object.fromEntries(Object.entries(runs).map(([phase,rows])=>[phase,{attempted:rows.length,targets:new Set(rows.map(r=>r.route)).size,completed:rows.filter(r=>!r.error).length,navigationErrors:rows.filter(r=>r.error).length,overflows:rows.filter(r=>r.overflow).map(r=>({route:r.route,width:r.width})),errorPages:rows.filter(r=>compact(r).errorPage).map(r=>({route:r.route,width:r.width}))}]));
const result={generatedAt:new Date().toISOString(),routeEntrypoints:pages.length,dynamicPatterns:pages.filter(p=>p.dynamic).length,literalQueryDestinationCount:previous.literalQueryDestinations.length,dialogBearingComponentCount:previous.dialogBearingComponents.length,renderedUrlViewTargets:views.length,summary,pages,views,literalQueryDestinations:previous.literalQueryDestinations,dialogBearingComponents:previous.dialogBearingComponents};
fs.writeFileSync('docs/page-composition-inventory.json',JSON.stringify(result,null,2)+'\n');
fs.mkdirSync('docs/previews/page-composition',{recursive:true});
fs.writeFileSync('docs/previews/page-composition/coverage.json',JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({entrypoints:pages.length,targets:views.length,summary},null,2));
